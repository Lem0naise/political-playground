#!/usr/bin/env node
/**
 * Repeatable browser profile for a large-country campaign: setup, every poll,
 * the campaign-desk map, the results atlas map, and map interactions.
 *
 * Usage (start a preview server first, e.g. `npm run build` then
 * `npx vite preview --port 4317 --strictPort`):
 *   node scripts/profile-large-country.mjs --url http://localhost:4317/ --runs 5
 *   node scripts/profile-large-country.mjs --countries INDIA --runs 3 --out /tmp/profile.json
 *   node scripts/profile-large-country.mjs --countries UK,INDIA --cpu
 *
 * This is a measurement tool only. It does not modify the application.
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}
const TARGET_URL = arg('url', 'http://localhost:4317/');
const CPU_URL = arg('cpu-url', TARGET_URL);
const RUNS = Number(arg('runs', '1'));
const COUNTRIES = arg('countries', 'UK,INDIA').split(',').map(s => s.trim()).filter(Boolean);
const OUT = arg('out', '');
const CPU = args.includes('--cpu');
const WORKER = args.includes('--worker');
const VIEWPORT = { width: 1440, height: 900 };
const TOTAL_POLLS = 4;
const DATA_ROOT = new URL('../', import.meta.url);
const districtsData = JSON.parse(readFileSync(new URL('src/data/districts.json', DATA_ROOT), 'utf8')).countries;
const partyData = JSON.parse(readFileSync(new URL('public/data/parties.json', DATA_ROOT), 'utf8'));
const MODE_LABELS = {
  'district-fptp': 'First Past the Post',
  'district-pr': 'District proportional',
  'parallel-mixed': 'Parallel mixed-member',
  'mixed-member-pr': 'Mixed-member proportional',
  'semi-linked-mixed': 'Semi-linked mixed-member',
  'compensatory-pr': 'Compensatory list PR',
  'district-block': 'Block vote',
};
const COUNTRY_CONFIG = {
  UK: { query: 'UK', searchPlaceholder: 'Aberdeen' },
  INDIA: { query: 'India', searchPlaceholder: 'Mumbai' },
};

function countryConfig(code) {
  const base = COUNTRY_CONFIG[code] ?? { query: code, searchPlaceholder: '' };
  const map = districtsData[code];
  if (!map) throw new Error(`No district map for ${code}`);
  const mode = map.modes.find(value => value !== 'national-pr' && value !== 'district-pr' && value !== 'mixed-member-pr')
    ?? map.modes.find(value => value !== 'national-pr')
    ?? map.modes[0];
  const parties = partyData[code];
  if (!parties?.length) throw new Error(`No party roster for ${code}`);
  const party = parties[0].party;
  return {
    ...base,
    code,
    mode,
    modeLabel: map.modeInfo?.[mode]?.label ?? MODE_LABELS[mode] ?? mode,
    party,
    districtCount: map.districts.length,
  };
}

function round(value, digits = 1) {
  if (!Number.isFinite(value)) return value;
  const k = 10 ** digits;
  return Math.round(value * k) / k;
}

function summarize(rows) {
  const values = rows.filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return { n: 0, median: null, min: null, max: null, mean: null };
  const pick = q => values[Math.min(values.length - 1, Math.ceil(q * values.length) - 1)];
  return {
    n: values.length,
    median: round((values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2),
    min: round(values[0]),
    max: round(values[values.length - 1]),
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
    p95: round(pick(0.95)),
  };
}

async function installInstrumentation(page) {
  await page.addInitScript(() => {
    // Deterministic campaign rolls make runs comparable; timing variance is
    // then scheduler noise rather than different events, parties or outcomes.
    let seed = 83;
    Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
    window.__perf = { longtasks: [], events: [], responses: [] };
    // Chromium's Event Timing only surfaces some CDP-driven clicks, so record
    // the same event-timestamp-to-next-paint span directly for every input.
    for (const type of ['click', 'keydown', 'input']) {
      window.addEventListener(type, event => {
        const start = event.timeStamp;
        requestAnimationFrame(() => setTimeout(() => {
          const target = event.target instanceof Element
            ? (event.target.closest('button, a, input, [role="tab"]') ?? event.target)
            : event.target;
          const label = target && 'getAttribute' in target
            ? (target.getAttribute('aria-label') || target.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
            : '';
          window.__perf.responses.push({
            type,
            start,
            latencyMs: performance.now() - start,
            label,
            value: event instanceof InputEvent ? event.inputType : '',
          });
        }, 0));
      }, true);
    }
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__perf.longtasks.push({ start: entry.startTime, duration: entry.duration, name: entry.name });
        }
      }).observe({ entryTypes: ['longtask'] });
    } catch {}
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__perf.events.push({
            name: entry.name,
            start: entry.startTime,
            duration: entry.duration,
            interactionId: entry.interactionId ?? 0,
          });
        }
      }).observe({ entryTypes: ['event'], durationThreshold: 16 });
    } catch {}
  });
}

async function pageNow(page) {
  return page.evaluate(() => performance.now());
}

async function settleFrames(page) {
  await page.evaluate(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
}

async function longTasksSince(page, start) {
  const tasks = await page.evaluate(t0 => window.__perf.longtasks
    .filter(task => task.start >= t0 - 0.5)
    .map(task => ({ start: task.start - t0, duration: task.duration })), start);
  return {
    longTasks: tasks.map(task => ({ startMs: round(task.start), durationMs: round(task.duration) })),
    blockingMs: round(tasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0)),
    maxLongTaskMs: round(tasks.reduce((max, task) => Math.max(max, task.duration), 0)),
    longTasksOver100Ms: tasks.filter(task => task.duration >= 100).length,
  };
}

async function measurePhase(page, action, settle) {
  const start = await pageNow(page);
  const wallStart = performance.now();
  await action();
  await settle();
  await settleFrames(page);
  const wallMs = performance.now() - wallStart;
  return {
    wallMs: round(wallMs),
    ...(await longTasksSince(page, start)),
  };
}

async function beginSample(page) {
  return page.evaluate(() => {
    window.__frameTimes = [];
    window.__frameCollect = true;
    const token = (window.__frameToken ?? 0) + 1;
    window.__frameToken = token;
    const tick = now => {
      if (!window.__frameCollect || window.__frameToken !== token) return;
      window.__frameTimes.push(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return performance.now();
  });
}

async function endSample(page, start) {
  await settleFrames(page);
  return page.evaluate(t0 => {
    window.__frameCollect = false;
    window.__frameToken = (window.__frameToken ?? 0) + 1;
    const times = window.__frameTimes ?? [];
    const intervals = [];
    for (let i = 1; i < times.length; i += 1) intervals.push(times[i] - times[i - 1]);
    const sorted = [...intervals].sort((a, b) => a - b);
    const pick = q => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : 0;
    const events = (window.__perf.events ?? [])
      .filter(entry => entry.startTime >= t0 - 0.5)
      .map(entry => ({ name: entry.name, duration: entry.duration, interactionId: entry.interactionId }));
    const interactive = events.filter(entry => ['click', 'keydown', 'input', 'change'].includes(entry.name));
    const durations = interactive.map(entry => entry.duration);
    const responses = (window.__perf.responses ?? [])
      .filter(entry => entry.start >= t0 - 0.5)
      .map(entry => ({ type: entry.type, latencyMs: entry.latencyMs, label: entry.label }));
    const responseDurations = responses.map(entry => entry.latencyMs);
    return {
      durationMs: performance.now() - t0,
      frames: {
        count: intervals.length,
        medianMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0,
        p95Ms: pick(0.95),
        maxMs: sorted.length ? sorted[sorted.length - 1] : 0,
        framesOver25Ms: intervals.filter(value => value > 25).length,
        framesOver50Ms: intervals.filter(value => value > 50).length,
      },
      eventLatencyMs: durations.length ? Math.max(...durations) : null,
      eventNames: [...new Set(interactive.map(entry => entry.name))],
      responseLatencyMs: responseDurations.length ? Math.max(...responseDurations) : null,
      responseTypes: [...new Set(responses.map(entry => entry.type))],
    };
  }, start);
}

async function measureInteraction(page, action, settle = async () => {}) {
  const start = await beginSample(page);
  const wallStart = performance.now();
  await action();
  await settle();
  const actionWallMs = performance.now() - wallStart;
  const sample = await endSample(page, start);
  const longTasks = await longTasksSince(page, start);
  return {
    actionWallMs: round(actionWallMs),
    sampleMs: round(sample.durationMs),
    responseLatencyMs: sample.responseLatencyMs == null ? null : round(sample.responseLatencyMs),
    eventLatencyMs: sample.eventLatencyMs,
    frames: {
      count: sample.frames.count,
      medianMs: round(sample.frames.medianMs),
      p95Ms: round(sample.frames.p95Ms),
      maxMs: round(sample.frames.maxMs),
      over25: sample.frames.framesOver25Ms,
      over50: sample.frames.framesOver50Ms,
    },
    blockingMs: longTasks.blockingMs,
  };
}

async function findVisibleShapePoint(page, svgSelector, box = { x0: 0.34, x1: 0.9, y0: 0.18, y1: 0.86 }) {
  return page.evaluate(({ svgSelector, box }) => {
    const svg = document.querySelector(svgSelector);
    if (!svg) return null;
    svg.scrollIntoView({ block: 'center' });
    const rect = svg.getBoundingClientRect();
    const found = [];
    for (let fy = box.y0; fy <= box.y1 + 0.001; fy += 0.06) {
      for (let fx = box.x0; fx <= box.x1 + 0.001; fx += 0.06) {
        const x = rect.left + rect.width * fx;
        const y = rect.top + rect.height * fy;
        if (x < 8 || y < 8 || x > innerWidth - 8 || y > innerHeight - 8) continue;
        const el = document.elementFromPoint(x, y)?.closest('.atlas-shape[data-id]');
        if (el && el.closest('svg') === svg) found.push({ x, y, id: el.getAttribute('data-id') });
      }
    }
    return found.find(Boolean) ?? null;
  }, { svgSelector, box });
}

async function findVisiblePoint(page, svgSelector, box = { x0: 0.42, x1: 0.86, y0: 0.25, y1: 0.78 }) {
  return page.evaluate(({ svgSelector, box }) => {
    const svg = document.querySelector(svgSelector);
    if (!svg) return null;
    svg.scrollIntoView({ block: 'center' });
    const rect = svg.getBoundingClientRect();
    for (let fy = 0.25; fy <= 0.75 + 0.001; fy += 0.1) {
      for (let fx = 0.42; fx <= 0.86 + 0.001; fx += 0.08) {
        const x = rect.left + rect.width * fx;
        const y = rect.top + rect.height * fy;
        if (x < 8 || y < 8 || x > innerWidth - 8 || y > innerHeight - 8) continue;
        const top = document.elementFromPoint(x, y);
        if (top && svg.contains(top)) return { x, y };
      }
    }
    return null;
  }, { svgSelector, box });
}

async function sweepHover(page, svgSelector, points = 12) {
  const coords = await page.evaluate(({ svgSelector, points }) => {
    const svg = document.querySelector(svgSelector);
    if (!svg) return [];
    svg.scrollIntoView({ block: 'center' });
    const rect = svg.getBoundingClientRect();
    const out = [];
    for (let i = 0; i < points; i += 1) {
      const fx = 0.36 + (i / Math.max(1, points - 1)) * 0.48;
      const fy = 0.3 + ((i * 5) % 7) / 7 * 0.42;
      const x = rect.left + rect.width * fx;
      const y = rect.top + rect.height * fy;
      if (x > 4 && y > 4 && x < innerWidth - 4 && y < innerHeight - 4) out.push({ x, y });
    }
    return out;
  }, { svgSelector, points });
  for (const point of coords) await page.mouse.move(point.x, point.y);
  return coords.length;
}

async function dismissWithEscape(page, selector, maxPresses = 4) {
  for (let i = 0; i < maxPresses; i += 1) {
    if (!(await page.locator(selector).count())) return i;
    await page.keyboard.press('Escape');
    await settleFrames(page);
  }
  await page.locator(selector).waitFor({ state: 'detached' });
  return maxPresses;
}

async function profileDeskMap(page, prefix) {
  const svg = '.desk-stage-map-wrap .atlas-map-svg';
  await page.locator(svg).scrollIntoViewIfNeeded();
  const result = {};

  result.hover12 = await measureInteraction(page, () => sweepHover(page, svg, 12));

  const zoomPoint = await findVisiblePoint(page, svg);
  if (zoomPoint) {
    await page.mouse.move(zoomPoint.x, zoomPoint.y);
    result.wheelZoom4 = await measureInteraction(page, async () => {
      for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, -180);
    });
    result.dragPan = await measureInteraction(page, async () => {
      await page.mouse.move(zoomPoint.x, zoomPoint.y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i += 1) {
        await page.mouse.move(zoomPoint.x + 8 * i, zoomPoint.y + 3 * i);
      }
      await page.mouse.up();
    });
  }

  const shapePoint = await findVisibleShapePoint(page, svg);
  if (shapePoint) {
    result.districtClick = await measureInteraction(page, async () => {
      await page.mouse.click(shapePoint.x, shapePoint.y);
      await page.locator('.desk-stage-detail').waitFor({ state: 'visible' });
    });
    result.escapeClose = await measureInteraction(page, async () => {
      await dismissWithEscape(page, '.desk-stage-detail');
    });
  }

  const modeGroup = page.locator('.desk-stage-mode-group');
  result.modeShare = await measureInteraction(page, async () => {
    await modeGroup.locator('button').nth(1).click();
    await modeGroup.locator('button').nth(1).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.desk-stage-mode-group button')[1]?.getAttribute('aria-pressed') === 'true');
  });
  result.modeWinner = await measureInteraction(page, async () => {
    await modeGroup.locator('button').nth(0).click();
    await page.waitForFunction(() => document.querySelectorAll('.desk-stage-mode-group button')[0]?.getAttribute('aria-pressed') === 'true');
  });

  const detailGroup = page.locator('.desk-stage-detail-group');
  if (await detailGroup.count()) {
    result.detailRegion = await measureInteraction(page, async () => {
      await detailGroup.locator('button').nth(1).click();
      await page.waitForFunction(() => document.querySelectorAll('.desk-stage-detail-group button')[1]?.getAttribute('aria-pressed') === 'true');
    });
    result.detailDistrict = await measureInteraction(page, async () => {
      await detailGroup.locator('button').nth(0).click();
      await page.waitForFunction(() => document.querySelectorAll('.desk-stage-detail-group button')[0]?.getAttribute('aria-pressed') === 'true');
    });
  }

  // Restore fit for the next poll's first render.
  await page.locator(svg).focus();
  await page.keyboard.press('0');
  await settleFrames(page);
  return result;
}

async function profileAtlasMap(page, cfg) {
  const svg = '.atlas-map-svg';
  const result = {};
  await page.locator(svg).waitFor({ state: 'visible' });
  await page.locator(`${svg} .atlas-shape`).first().waitFor({ state: 'visible' });

  result.hover12 = await measureInteraction(page, () => sweepHover(page, svg, 12));

  const zoomPoint = await findVisiblePoint(page, svg);
  if (zoomPoint) {
    await page.mouse.move(zoomPoint.x, zoomPoint.y);
    result.wheelZoom4 = await measureInteraction(page, async () => {
      for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, -180);
    });
    result.dragPan = await measureInteraction(page, async () => {
      await page.mouse.move(zoomPoint.x, zoomPoint.y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i += 1) {
        await page.mouse.move(zoomPoint.x + 8 * i, zoomPoint.y + 3 * i);
      }
      await page.mouse.up();
    });
  }

  const shapePoint = await findVisibleShapePoint(page, svg);
  if (shapePoint) {
    result.districtClick = await measureInteraction(page, async () => {
      await page.mouse.click(shapePoint.x, shapePoint.y);
      await page.locator('.atlas-detail-card').waitFor({ state: 'visible' });
    });
    result.escapeClose = await measureInteraction(page, async () => {
      await dismissWithEscape(page, '.atlas-detail-card');
    });
  }

  const mapPanel = page.locator('#atlas-panel-map');
  const modeGroup = mapPanel.locator('.atlas-chips[aria-label="Map colour mode"]');
  result.modeShare = await measureInteraction(page, async () => {
    await modeGroup.locator('button').nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-chips[aria-label="Map colour mode"] button')[1]?.getAttribute('aria-pressed') === 'true');
  });
  if (await mapPanel.locator('.atlas-party-chips button').count()) {
    result.partyChip = await measureInteraction(page, async () => {
      await mapPanel.locator('.atlas-party-chips button').nth(1).click();
      await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-party-chips button')[1]?.getAttribute('aria-pressed') === 'true');
    });
  }
  result.modeLead = await measureInteraction(page, async () => {
    await modeGroup.locator('button').nth(2).click();
    await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-chips[aria-label="Map colour mode"] button')[2]?.getAttribute('aria-pressed') === 'true');
  });
  result.modeWinner = await measureInteraction(page, async () => {
    await modeGroup.locator('button').nth(0).click();
    await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-chips[aria-label="Map colour mode"] button')[0]?.getAttribute('aria-pressed') === 'true');
  });

  const detailGroup = mapPanel.locator('.atlas-seg-control button');
  if (await detailGroup.count() > 1) {
    result.detailRegion = await measureInteraction(page, async () => {
      await detailGroup.nth(1).click();
      await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-seg-control button')[1]?.getAttribute('aria-pressed') === 'true');
    });
    result.detailDistrict = await measureInteraction(page, async () => {
      await detailGroup.nth(0).click();
      await page.waitForFunction(() => document.querySelectorAll('#atlas-panel-map .atlas-seg-control button')[0]?.getAttribute('aria-pressed') === 'true');
    });
  }

  if (cfg.searchPlaceholder) {
    const search = page.locator('.atlas-search input[role="combobox"]');
    if (await search.count()) {
      await search.click();
      const queryStart = await beginSample(page);
      const queryWallStart = performance.now();
      await search.fill(cfg.searchPlaceholder);
      await page.locator('.atlas-search-results [role="option"]').first().waitFor({ state: 'visible' });
      const queryWall = performance.now() - queryWallStart;
      const querySample = await endSample(page, queryStart);
      result.searchType = {
        actionWallMs: round(queryWall),
        sampleMs: round(querySample.durationMs),
        responseLatencyMs: querySample.responseLatencyMs == null ? null : round(querySample.responseLatencyMs),
        eventLatencyMs: querySample.eventLatencyMs,
        frames: {
          count: querySample.frames.count,
          medianMs: round(querySample.frames.medianMs),
          p95Ms: round(querySample.frames.p95Ms),
          maxMs: round(querySample.frames.maxMs),
          over25: querySample.frames.framesOver25Ms,
          over50: querySample.frames.framesOver50Ms,
        },
        blockingMs: (await longTasksSince(page, queryStart)).blockingMs,
      };
      result.searchSelect = await measureInteraction(page, async () => {
        await search.press('Enter');
        await page.locator('.atlas-detail-card').waitFor({ state: 'visible' });
      });
      await dismissWithEscape(page, '.atlas-detail-card');
    }
  }
  return result;
}

async function runOne(browser, cfg) {
  const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await installInstrumentation(page);
  const result = {
    country: cfg.code,
    mode: cfg.mode,
    party: cfg.party,
    viewport: VIEWPORT,
    phases: {},
    desk: {},
    atlas: {},
    pageErrors,
  };
  const settleNone = async () => {};
  const waitForCampaign = async () => {
    await page.waitForFunction(() => !!document.querySelector('.desk-summary')
      && !!document.querySelector('.desk-stage-map-wrap .atlas-map-svg .atlas-shape')
      && !document.querySelector('.site-busy-overlay'), null, { polling: 25 });
  };

  const navStart = performance.now();
  await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded' });
  await page.locator('#country-search').waitFor({ state: 'visible' });
  result.phases.loadMs = round(performance.now() - navStart);

  await page.locator('#country-search').fill(cfg.query);
  result.phases.countryMap = await measurePhase(page, async () => {
    await page.locator(`input[name="campaign-country"][value="${cfg.code}"]`).locator('xpath=..').click();
    await page.waitForFunction(code => document.querySelector('input[name="campaign-country"]:checked')?.value === code, cfg.code);
    const modeInput = page.locator(`input[name="electoral-mode"][value="${cfg.mode}"]`);
    if (!(await modeInput.isChecked())) await page.getByText(cfg.modeLabel, { exact: true }).click();
  }, async () => {
    await page.locator('figure svg[role="img"] path').first().waitFor({ state: 'visible' });
    await page.waitForFunction(count => document.querySelectorAll('figure svg[role="img"] path').length === count,
      cfg.districtCount, { polling: 25 });
  });
  result.phases.countryMap.previewPaths = await page.locator('figure svg[role="img"] path').count();

  await page.locator('summary').filter({ hasText: 'Campaign options' }).click();
  await page.locator('#campaign-length').press('Home');

  result.phases.roster = await measurePhase(page, async () => {
    await page.getByRole('button', { name: 'Choose a party' }).click();
  }, async () => {
    await page.getByRole('heading', { name: 'Choose a party' }).waitFor({ state: 'visible' });
    await page.locator('.site-busy-overlay').waitFor({ state: 'detached' }).catch(() => {});
  });
  result.phases.roster.parties = await page.locator('input[name="player-party"]').count();

  await page.locator('label').filter({ hasText: cfg.party }).first().click();
  await page.waitForFunction(() => !!document.querySelector('input[name="player-party"]:checked'));

  result.phases.startCampaign = await measurePhase(page, async () => {
    await page.getByRole('button', { name: /Start campaign as/ }).click();
  }, waitForCampaign);
  result.phases.startCampaign.shapes = await page.locator('.desk-stage-map-wrap .atlas-shape').count();

  // Campaign desk map at week 1 (full-district render with a live projection).
  result.desk = await profileDeskMap(page, cfg.code);

  // Advance to the final poll. At week 3, also open the Polls sidebar panel
  // (blocs -> polls) so Chart.js renders inside the measured interaction.
  let pollsMeasured = false;
  const weekNumber = async () => {
    const text = await page.locator('.desk-week').innerText().catch(() => '');
    const match = text.match(/Week (\d+) of/);
    return match ? Number(match[1]) : null;
  };
  const waitAfterAction = async (weekBefore, { expectResults = false } = {}) => {
    await page.waitForFunction(({ weekBefore, expectResults }) => {
      const results = !!document.querySelector('.atlas-title');
      if (results) return !!document.querySelector('.atlas-map-svg .atlas-shape');
      if (expectResults) return false;
      if (document.querySelector('.desk-choice')) return true;
      const week = document.querySelector('.desk-week')?.textContent ?? '';
      return !!week && week !== weekBefore;
    }, { weekBefore, expectResults }, { polling: 25 });
  };

  for (let guard = 0; guard < 10; guard += 1) {
    if (await page.locator('.atlas-title').count()) break;
    const choice = page.locator('.desk-choice').first();
    if (await choice.count() && await choice.isVisible()) {
      const week = await weekNumber();
      await page.keyboard.press('1');
      await choice.waitFor({ state: 'focused', timeout: 2000 }).catch(() => {});
      const phase = await measurePhase(page, async () => {
        await page.keyboard.press('Enter');
      }, async () => {
        await page.waitForFunction(() => !document.querySelector('.desk-choice')
          || (!!document.querySelector('.atlas-title') && !!document.querySelector('.atlas-map-svg .atlas-shape')),
        null, { polling: 25 });
        if (await page.locator('.atlas-title').count()) await page.locator('.atlas-map-svg .atlas-shape').first().waitFor({ state: 'visible' });
      });
      const atResults = !!(await page.locator('.atlas-title').count());
      result.phases.advances = result.phases.advances ?? [];
      result.phases.advances.push({ kind: 'decision', week, to: atResults ? 'results' : 'same-week', ...phase });
      continue;
    }

    const week = await weekNumber();
    if (week !== null && !pollsMeasured && week >= 2) {
      const tabs = page.getByRole('tab');
      if (await tabs.filter({ hasText: 'Blocs' }).count()) {
        await tabs.filter({ hasText: 'Blocs' }).click();
        await page.waitForFunction(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.includes('Blocs'));
        result.phases.pollsTab = await measurePhase(page, async () => {
          await tabs.filter({ hasText: 'Polls' }).click();
        }, async () => {
          await page.waitForFunction(() => !!document.querySelector('.desk-sidebar .desk-sidebar-poll-list')
            && document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.includes('Polls'), null, { polling: 25 });
        });
      }
      const expandGraph = page.locator('.desk-news .desk-trend button[aria-label="Expand polling graph"]');
      if (await expandGraph.count() && await expandGraph.first().isVisible()) {
        result.phases.pollGraphExpand = await measurePhase(page, async () => {
          await expandGraph.first().click();
        }, async () => {
          await page.locator('[role="dialog"] canvas').first().waitFor({ state: 'visible' });
        });
        await page.keyboard.press('Escape');
        await page.locator('[role="dialog"]').first().waitFor({ state: 'detached' });
      }
      pollsMeasured = true;
    }

    const weekBeforeText = await page.locator('.desk-week').innerText();
    const cta = page.locator('.desk-cta:visible').first();
    const ctaText = (await cta.innerText()).replace(/\s+/g, ' ').trim();
    const expectResults = ctaText.startsWith('FINAL');
    const phase = await measurePhase(page, async () => {
      await cta.click();
    }, async () => {
      await waitAfterAction(weekBeforeText, { expectResults });
      if (expectResults || await page.locator('.atlas-title').count()) {
        await page.locator('.atlas-map-svg .atlas-shape').first().waitFor({ state: 'visible' });
      }
    });
    result.phases.advances = result.phases.advances ?? [];
    result.phases.advances.push({
      kind: 'primary', fromWeek: week, action: ctaText, to: await page.locator('.atlas-title').count() ? 'results' : 'next-week', ...phase,
    });
    if (await page.locator('.atlas-title').count()) break;
  }

  await page.locator('.atlas-title').waitFor({ state: 'visible' });
  await page.locator('.atlas-map-svg .atlas-shape').first().waitFor({ state: 'visible' });
  await settleFrames(page);
  result.atlas.shapes = await page.locator('.atlas-map-svg .atlas-shape').count();
  result.atlas.interactions = await profileAtlasMap(page, cfg);

  // Capture first-load resource costs for the country chunk and lazy views.
  result.resources = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(entry => /\/assets\//.test(entry.name))
    .map(entry => ({
      name: entry.name.split('/').pop(),
      startMs: Math.round(entry.startTime),
      durationMs: Math.round(entry.duration),
      transferKB: Math.round((entry.transferSize ?? 0) / 1024),
    }))
    .filter(entry => /UK-|INDIA-|FRANCE-|index-|CampaignView-|AtlasResultsView-|atlas-|PollingGraphModal-/.test(entry.name)));
  result.allLongTasks = await page.evaluate(() => window.__perf.longtasks.map(task => ({
    startMs: Math.round(task.start), durationMs: Math.round(task.duration),
  })));

  if (CPU) {
    // CPU profile capture is handled by runCpuProfile; this full-flow run only records wall timings.
  }
  await context.close();
  return result;
}

function summarizeProfile(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const selfUs = new Map();
  for (let i = 0; i < profile.samples.length; i += 1) {
    const id = profile.samples[i];
    const delta = profile.timeDeltas?.[i] ?? 0;
    selfUs.set(id, (selfUs.get(id) ?? 0) + Math.max(0, delta));
  }
  const byName = new Map();
  for (const [id, us] of selfUs) {
    const frame = nodes.get(id)?.callFrame;
    if (!frame) continue;
    const name = frame.functionName || '(anonymous)';
    const entry = byName.get(name) ?? { selfMs: 0, url: frame.url };
    entry.selfMs += us / 1000;
    byName.set(name, entry);
  }
  const functions = [...byName.entries()]
    .map(([name, entry]) => ({ name, selfMs: round(entry.selfMs, 2), url: entry.url ? entry.url.split('/').pop() : '' }))
    .sort((a, b) => b.selfMs - a.selfMs);
  const totalMs = round([...byName.values()].reduce((sum, entry) => sum + entry.selfMs, 0));
  return { totalJsMs: totalMs, functions };
}

async function runCpuProfile(browser, cfg) {
  const context = await browser.newContext({ viewport: VIEWPORT, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  await installInstrumentation(page);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  const actions = [];
  async function profileAction(name, action, settle) {
    await cdp.send('Profiler.start');
    const wallStart = performance.now();
    await action();
    await settle();
    await settleFrames(page);
    const wallMs = performance.now() - wallStart;
    const { profile } = await cdp.send('Profiler.stop');
    actions.push({ name, wallMs: round(wallMs), ...summarizeProfile(profile) });
  }
  await page.goto(CPU_URL, { waitUntil: 'domcontentloaded' });
  await page.locator('#country-search').waitFor({ state: 'visible' });
  await page.locator('#country-search').fill(cfg.query);
  await profileAction('country-map-preview', async () => {
    await page.locator(`input[name="campaign-country"][value="${cfg.code}"]`).locator('xpath=..').click();
    await page.waitForFunction(code => document.querySelector('input[name="campaign-country"]:checked')?.value === code, cfg.code);
    const modeInput = page.locator(`input[name="electoral-mode"][value="${cfg.mode}"]`);
    if (!(await modeInput.isChecked())) await page.getByText(cfg.modeLabel, { exact: true }).click();
  }, async () => {
    await page.locator('figure svg[role="img"] path').first().waitFor({ state: 'visible' });
  });
  await page.locator('summary').filter({ hasText: 'Campaign options' }).click();
  await page.locator('#campaign-length').press('Home');
  await profileAction('roster-opening-poll', async () => {
    await page.getByRole('button', { name: 'Choose a party' }).click();
  }, async () => {
    await page.getByRole('heading', { name: 'Choose a party' }).waitFor({ state: 'visible' });
    await page.locator('.site-busy-overlay').waitFor({ state: 'detached' }).catch(() => {});
  });
  await page.locator('label').filter({ hasText: cfg.party }).first().click();
  await profileAction('start-campaign', async () => {
    await page.getByRole('button', { name: /Start campaign as/ }).click();
  }, async () => {
    await page.waitForFunction(() => !!document.querySelector('.desk-summary')
      && !!document.querySelector('.desk-stage-map-wrap .atlas-map-svg .atlas-shape'), null, { polling: 25 });
  });

  for (let guard = 0; guard < 10; guard += 1) {
    if (await page.locator('.atlas-title').count()) break;
    const choice = page.locator('.desk-choice').first();
    if (await choice.count() && await choice.isVisible()) {
      await page.keyboard.press('1');
      await choice.waitFor({ state: 'focused', timeout: 2000 }).catch(() => {});
      await profileAction('resolve-decision', async () => {
        await page.keyboard.press('Enter');
      }, async () => {
        await page.waitForFunction(() => !document.querySelector('.desk-choice')
          || (!!document.querySelector('.atlas-title') && !!document.querySelector('.atlas-map-svg .atlas-shape')), null, { polling: 25 });
        if (await page.locator('.atlas-title').count()) await page.locator('.atlas-map-svg .atlas-shape').first().waitFor({ state: 'visible' });
      });
      continue;
    }
    const week = await page.locator('.desk-week').innerText();
    const expectResults = (await page.locator('.desk-cta:visible').first().innerText()).includes('FINAL');
    await profileAction('advance-poll', async () => {
      await page.locator('.desk-cta:visible').first().click();
    }, async () => {
      await page.waitForFunction(({ week, expectResults }) => {
        if (document.querySelector('.atlas-title') && document.querySelector('.atlas-map-svg .atlas-shape')) return true;
        if (expectResults) return false;
        if (document.querySelector('.desk-choice')) return true;
        const current = document.querySelector('.desk-week')?.textContent ?? '';
        return !!current && current !== week;
      }, { week, expectResults }, { polling: 25 });
    });
    if (await page.locator('.atlas-title').count()) break;
  }
  await context.close();
  return actions;
}

async function runWorkerBenchmark(page) {
  return page.evaluate(async () => {
    const makePayload = (n, mode) => {
      const data = Array.from({ length: 7 }, (_, axis) => {
        const row = new Array(n);
        for (let i = 0; i < n; i += 1) row[i] = ((i * 37 + axis * 13) % 200) - 100 + 0.25;
        return row;
      });
      const payload = {
        data,
        voterBlocIds: Array.from({ length: n }, (_, i) => i % 6),
        lastChoices: Array.from({ length: n }, (_, i) => i % 4),
        voterDistricts: Array.from({ length: n }, (_, i) => String((i % 650) + 1).padStart(4, '0')),
      };
      if (mode === 'full-engine') {
        payload.initialChoices = payload.lastChoices.slice();
        payload.voterAttachments = Array.from({ length: n }, (_, i) => (i % 100) + 1);
        payload.openingStreaks = Array.from({ length: n }, (_, i) => i % 80);
        payload.voterBlocIntentions = Array.from({ length: n }, (_, i) => i % 6);
      }
      return payload;
    };
    const workerSource = `
      self.onmessage = event => {
        const { id, payload, echo } = event.data;
        if (echo) self.postMessage({ id, payload });
        else self.postMessage({ id });
      };
    `;
    const worker = new Worker(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));
    let nextId = 0;
    const pending = new Map();
    worker.onmessage = event => {
      const resolve = pending.get(event.data.id);
      if (resolve) {
        pending.delete(event.data.id);
        resolve(event.data.payload);
      }
    };
    const send = (payload, echo = false) => new Promise(resolve => {
      const id = ++nextId;
      pending.set(id, resolve);
      worker.postMessage({ id, payload, echo });
    });
    const median = values => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    };
    const measure = async fn => {
      for (let i = 0; i < 3; i += 1) await fn();
      const samples = [];
      for (let i = 0; i < 15; i += 1) {
        const start = performance.now();
        await fn();
        samples.push(performance.now() - start);
      }
      return { medianMs: Math.round(median(samples) * 10) / 10, minMs: Math.round(Math.min(...samples) * 10) / 10, maxMs: Math.round(Math.max(...samples) * 10) / 10 };
    };
    const out = {};
    for (const n of [70029, 142800]) {
      const essential = makePayload(n, 'essential');
      const full = makePayload(n, 'full-engine');
      out[n] = {
        essentialClone: await measure(async () => structuredClone(essential)),
        essentialToOneWayWorker: await measure(async () => send(essential, false)),
        essentialRoundTrip: await measure(async () => send(essential, true)),
        fullClone: await measure(async () => structuredClone(full)),
        fullToOneWayWorker: await measure(async () => send(full, false)),
        fullRoundTrip: await measure(async () => send(full, true)),
      };
      out[n].essentialDistrictsStringBytes = essential.voterDistricts.reduce((sum, id) => sum + id.length * 2, 0);
    }
    worker.terminate();
    return out;
  });
}

function printSummary(results) {
  const countries = [...new Set(results.map(row => row.country))];
  for (const code of countries) {
    const rows = results.filter(row => row.country === code);
    console.log(`\n=== ${code} (${rows.length} run${rows.length === 1 ? '' : 's'}) ===`);
    const phaseKeys = ['loadMs', 'countryMap', 'roster', 'startCampaign'];
    console.log('Phases (median [min–max] ms, max long task):');
    console.log(`  load                     ${summarize(rows.map(r => r.phases.loadMs)).median} [${summarize(rows.map(r => r.phases.loadMs)).min}–${summarize(rows.map(r => r.phases.loadMs)).max}] ms`);
    for (const key of phaseKeys.slice(1)) {
      const phaseRows = rows.map(r => r.phases[key]);
      const wall = summarize(phaseRows.map(p => p.wallMs));
      const longest = summarize(phaseRows.map(p => p.maxLongTaskMs));
      const blocking = summarize(phaseRows.map(p => p.blockingMs));
      console.log(`  ${key.padEnd(24)} ${wall.median} [${wall.min}–${wall.max}] ms; blocking ${blocking.median} ms; max task ${longest.median} ms`);
    }
    const advanceRows = rows.flatMap(r => r.phases.advances ?? []);
    const labelGroups = new Map();
    for (const advance of advanceRows) {
      const key = advance.kind === 'decision' ? `decision (${advance.to})` : `primary · ${advance.action}`;
      if (!labelGroups.has(key)) labelGroups.set(key, []);
      labelGroups.get(key).push(advance);
    }
    for (const [label, group] of labelGroups) {
      const wall = summarize(group.map(p => p.wallMs));
      const longest = summarize(group.map(p => p.maxLongTaskMs));
      const blocking = summarize(group.map(p => p.blockingMs));
      console.log(`  ${label.padEnd(24)} ${wall.median} [${wall.min}–${wall.max}] ms (n=${group.length}); blocking ${blocking.median} ms; max task ${longest.median} ms`);
    }
    if (rows.some(r => r.phases.pollsTab)) {
      const wall = summarize(rows.map(r => r.phases.pollsTab?.wallMs).filter(v => v != null));
      console.log(`  Polls sidebar tab        ${wall.median} [${wall.min}–${wall.max}] ms`);
    }
    if (rows.some(r => r.phases.pollGraphExpand)) {
      const wall = summarize(rows.map(r => r.phases.pollGraphExpand?.wallMs).filter(v => v != null));
      const blocking = summarize(rows.map(r => r.phases.pollGraphExpand?.blockingMs).filter(v => v != null));
      console.log(`  Polling graph modal      ${wall.median} [${wall.min}–${wall.max}] ms; blocking ${blocking.median} ms`);
    }

    const sections = [['Campaign desk map', rows.map(r => r.desk)], ['Results atlas map', rows.map(r => r.atlas.interactions ?? r.atlas)]];
    for (const [title, maps] of sections) {
      console.log(`\n${title} interactions (median action wall ms; median input->paint ms; median p95 frame ms; frames >50ms):`);
      const keys = [...new Set(maps.flatMap(map => Object.keys(map ?? {})))];
      for (const key of keys) {
        const entries = maps.map(map => map?.[key]).filter(Boolean);
        if (!entries.length) continue;
        const wall = summarize(entries.map(e => e.actionWallMs ?? e.wallMs));
        const event = entries.map(e => e.responseLatencyMs ?? e.eventLatencyMs).filter(v => v != null);
        const p95 = summarize(entries.map(e => e.frames?.p95Ms));
        const over50 = entries.reduce((sum, e) => sum + (e.frames?.over50 ?? 0), 0);
        const over25 = entries.reduce((sum, e) => sum + (e.frames?.over25 ?? 0), 0);
        console.log(`  ${key.padEnd(16)} ${String(wall.median).padStart(6)} [${wall.min}–${wall.max}]; input ${event.length ? summarize(event).median : '—'} ms; p95 ${p95.median} ms; >25ms ${over25}; >50ms ${over50}`);
      }
    }
    const shapes = rows.map(r => r.atlas.shapes);
    console.log(`  atlas shapes: ${[...new Set(shapes)].join(', ')}; desk shapes: ${[...new Set(rows.map(r => r.phases.startCampaign.shapes))].join(', ')}`);
  }
}

const browser = await chromium.launch();
try {
  const allResults = [];
  const allCpu = [];
  const cpuByCountry = {};
  let workerResults;
  for (const code of COUNTRIES) {
    const cfg = countryConfig(code);
    for (let run = 1; run <= (CPU ? 1 : RUNS); run += 1) {
      const result = await runOne(browser, cfg);
      result.run = run;
      allResults.push(result);
      console.log(`completed ${code} run ${run}/${CPU ? 1 : RUNS}`);
    }
    if (CPU) {
      cpuByCountry[code] = await runCpuProfile(browser, cfg);
      allCpu.push({ country: code, actions: cpuByCountry[code] });
      console.log(`completed ${code} CPU profile`);
    }
  }
  if (WORKER) {
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded' });
    workerResults = await runWorkerBenchmark(page);
    await page.close();
  }
  const payload = {
    capturedAt: new Date().toISOString(),
    url: TARGET_URL,
    runs: RUNS,
    countries: COUNTRIES,
    results: allResults,
    ...(CPU ? { cpu: allCpu } : {}),
    ...(WORKER ? { worker: workerResults } : {}),
  };
  if (OUT) writeFileSync(OUT, JSON.stringify(payload, null, 2));
  printSummary(allResults);
  if (CPU) {
    console.log('\n=== CPU profiles (self time by function, ms) ===');
    for (const { country, actions } of allCpu) {
      console.log(`\n${country}`);
      for (const action of actions) {
        const top = action.functions.slice(0, 12).map(fn => `${fn.name} ${fn.selfMs}`).join(', ');
        console.log(`  ${action.name.padEnd(22)} wall ${action.wallMs} ms; sampled JS ${action.totalJsMs} ms: ${top}`);
      }
    }
  }
  if (WORKER) {
    console.log('\n=== Worker / structured-clone payload benchmark (ms) ===');
    for (const [size, bench] of Object.entries(workerResults)) {
      console.log(`  N=${size} (${bench.essentialDistrictsStringBytes} UTF-16 bytes of district strings)`);
      for (const [key, value] of Object.entries(bench)) {
        if (typeof value === 'object') console.log(`    ${key.padEnd(28)} median ${value.medianMs} [${value.minMs}–${value.maxMs}]`);
      }
    }
  }
  console.log(`\nwrote ${OUT || 'no JSON file (use --out to save raw results)'}`);
} finally {
  await browser.close();
}
