import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    let seed = 83;
    Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
  });
  const text = name => page.getByText(name, { exact: true }).first();
  const visible = selector => page.locator(selector).first().waitFor({ state: 'visible' });
  const capture = async name => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({ path: resolve(process.env.SCREENSHOT_DIR, name + '.png') });
    }
  };
  await page.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  await page.setViewportSize({ width: 768, height: 900 });
  await text('UK').click();
  await visible('#campaign-config');
  assert.ok(await page.locator('#configure-election-heading').evaluate(panel => panel === document.activeElement));
  await page.setViewportSize({ width: 1440, height: 900 });
  await text('First Past the Post').click();
  await page.locator('summary').filter({ hasText: 'Campaign options' }).click();
  await page.locator('#campaign-length').press('Home');
  await text('Choose a party').click();
  await text('Labour').click();
  await page.getByRole('button', { name: /Start campaign as Labour/ }).click();
  await visible('.desk-summary');
  await visible('.atlas-legend-desk-sw li');
  const legendGap = await page.locator('.atlas-legend-desk').evaluate(bar => {
    const lastParty = bar.querySelector('.atlas-legend-desk-sw li:last-child');
    const ramp = bar.querySelector('.atlas-legend-desk-ramp');
    if (!lastParty || !ramp) return -1;
    return ramp.getBoundingClientRect().left - lastParty.getBoundingClientRect().right;
  });
  assert.ok(legendGap >= 4, `Desk legend ramp should sit to the right of all parties (gap=${legendGap})`);
  await text('New campaign').click();
  await visible('[role="dialog"]');
  await page.keyboard.press('c');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.desk-week').innerText(), 'Week 1 of 4');
  await text('Lead').click();
  await page.getByRole('tab', { name: 'Blocs' }).click();
  await page.keyboard.press('c');
  await visible('.desk-status');
  const checkTrend = async container => {
    await visible(container + ' .desk-trend canvas');
    assert.equal(await page.locator('.desk-trend').count(), 1);
    await page.getByRole('button', { name: 'Expand polling graph' }).click();
    await visible('[role="dialog"] canvas');
    await page.keyboard.press('Escape');
  };
  await capture('desktop');
  await checkTrend('.desk-news');
  await page.getByRole('tab', { name: 'Polls' }).click();
  const tracks = await page.locator('.desk-sidebar-poll-scale-track, .desk-sidebar-poll-bar')
    .evaluateAll(nodes => nodes.map(node => {
      const { x, width } = node.getBoundingClientRect();
      return [x, width];
    }));
  assert.ok(tracks.length > 2 && tracks.every(([x, width]) => width > 0
    && Math.abs(x - tracks[0][0]) < 1 && Math.abs(width - tracks[0][1]) < 1),
    'All poll bars should line up with the same axis');
  const firstPollRow = page.locator('.desk-poll-row-btn').first();
  await firstPollRow.click();
  await visible('.desk-poll-drawer');
  assert.equal(await firstPollRow.getAttribute('aria-expanded'), 'true');
  await capture('poll-inspector');
  await firstPollRow.click();
  assert.equal(await page.locator('.desk-poll-drawer').count(), 0);
  await page.getByRole('tab', { name: 'Party' }).click();
  await visible('.party-trait-text');
  await page.getByLabel('Regional ground game focus').selectOption('Scotland');
  await page.getByRole('button', { name: 'Push agenda' }).click();
  await visible('[role="dialog"]');
  await page.getByRole('button', { name: /Push for \d+ weeks?/i }).click();
  await page.getByRole('button', { name: 'Contrast rival' }).click();
  await visible('[role="dialog"]');
  await page.getByRole('button', { name: /Launch for \d+ weeks?/i }).click();
  const forcesSummary = page.locator('.desk-forces-summary');
  if (await forcesSummary.count()) {
    await forcesSummary.click();
  }
  const forceText = await page.locator('.desk-forces-bar').innerText();
  assert.match(forceText, /Focus: Scotland/);
  assert.match(forceText, /Agenda:/);
  assert.match(forceText, /Contrast:/);
  await capture('party-health');
  await page.getByRole('tab', { name: 'Blocs' }).click();
  assert.equal(await page.locator('.desk-sidebar-salience-tags').count(), 0,
    'Unanalysed blocs should not expose salience tags');
  await page.locator('.desk-seats-link').click();
  assert.equal(await text('Parliament if election held today').getAttribute('aria-pressed'), 'true');
  const chamber = page.locator('[role="dialog"] .paper-plate');
  assert.equal(await chamber.evaluate(node => getComputedStyle(node).colorScheme), 'light');
  const partyKey = chamber.getByRole('list', { name: 'Parties in ideological order' }).getByRole('button').first();
  await partyKey.press('Enter');
  assert.equal(await partyKey.getAttribute('aria-pressed'), 'true');
  await partyKey.press('Enter');
  assert.equal(await partyKey.getAttribute('aria-pressed'), 'false');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.desk-seats-link').evaluate(node => node === document.activeElement));
  await page.locator('.desk-history-link').click();
  await visible('.tenure-entry');
  await capture('history');
  await text('Time in office').click();
  await visible('.tenure-ranking');
  await text('Records').click();
  await text('Elections').click();
  await text('No archived elections yet.').waitFor();
  await page.keyboard.press('Escape');
  await text('Dark').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('mobile-news');
  await text('Map').click();
  assert.equal(await page.locator('.desk-summary').isVisible(), false, 'Mobile Map should hide top party summary');
  assert.equal(await page.locator('.desk-status').isVisible(), false, 'Mobile Map should hide top government strip');
  await capture('mobile-map');
  const map = page.locator('.atlas-map-svg');
  await map.scrollIntoViewIfNeeded();
  const bounds = await map.boundingBox();
  const session = await page.context().newCDPSession(page);
  const width = () => map.evaluate(svg => svg.viewBox.baseVal.width);
  const before = await width();
  const touch = (type, distance) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: distance ? [-1, 1].map((direction, id) => ({
      x: bounds.x + bounds.width / 2 + direction * distance,
      y: bounds.y + bounds.height / 2, id,
    })) : [],
  });
  await touch('touchStart', 30);
  await touch('touchMove', 60);
  await touch('touchMove', 80);
  await touch('touchEnd');
  assert.ok(await width() < before, 'Spreading fingers should zoom the map');
  assert.equal(await page.locator('.atlas-detail-card, .desk-stage-detail').count(), 0);
  await text('Polls & party').click();
  await visible('.desk-sidebar');
  assert.equal(await page.locator('.desk-summary').isVisible(), false, 'Mobile Polls & party should hide top party summary');
  await visible('.desk-status');
  await capture('mobile-party');
  await page.getByRole('tab', { name: 'Polls' }).click();
  await checkTrend('.desk-sidebar');
  await page.locator('.desk-trend').scrollIntoViewIfNeeded();
  await capture('mobile-polls');
  await page.getByRole('tab', { name: 'Blocs' }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  const download = page.waitForEvent('download');
  await text('Export save file').click();
  const save = await (await download).path();
  if (await page.locator('.desk-debug').count() && !await page.locator('.desk-choice').count()) {
    await text('Campaign debug').click();
    await text('Start breakaway dispute').click();
    await visible('.desk-choice');
    await page.keyboard.press('c');
    await page.keyboard.press('1');
    assert.ok(await page.locator('.desk-choice').first().evaluate(node => node === document.activeElement));
    await page.keyboard.press('Enter');
    await page.locator('.desk-choice').first().waitFor({ state: 'detached' });
    assert.equal(await page.locator('.desk-choice').count(), 0);
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('input[type=file]').first().setInputFiles(save);
  await visible('.desk-status');
  assert.equal(await text('Lead').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('tab', { name: 'Blocs' }).getAttribute('aria-selected'), 'true');
  for (let week = 2; week < 4; week++) {
    await text('Week ' + week + ' of 4').waitFor();
    if (await page.locator('.desk-choice').count()) {
      assert.equal(await page.locator('.desk-direction').count(), 0,
        'Event choices should not show pre-decision direction hints');
      await page.keyboard.press('1');
      assert.ok(await page.locator('.desk-choice').first().evaluate(node => node === document.activeElement));
      await page.keyboard.press('Enter');
      await page.locator('.desk-choice').first().waitFor({ state: 'detached' });
      continue;
    }
    await page.locator('body').press('Space');
  }
  await visible('.atlas-title');
  await page.getByRole('button', { name: 'Election report', exact: true }).first().click();
  await visible('.history-field select');
  await visible('.election-graphic');
  await visible('.er-report');
  await page.locator('.election-graphic-export summary').click();
  await visible('.election-graphic-export-preview canvas');
  await capture('election-report');
  await text('Records').click();
  await visible('.records-career');
  await text('Timeline').click();
  await visible('.timeline');
  await page.locator('.history-nav button').filter({ hasText: 'Parliament' }).click();
  await visible('.ph-section');
  await text('Evolution').click();
  await visible('.evolution-row');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log('Desk smoke passed · UK campaign, dialog, responsive views, save import, preferences and results');
} finally {
  await browser.close();
}
