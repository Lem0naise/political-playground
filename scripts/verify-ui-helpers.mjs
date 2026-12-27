#!/usr/bin/env node
// Deterministic verification for UI presentation helpers: country categories,
// emblem/display metadata, decision axis cues, decision-headline feed filtering
// and heavy-setup workload classification.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');

function fail(message) {
  console.error(`UI helper verification failed: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(esbuild)) fail('esbuild is missing from node_modules (run npm ci --legacy-peer-deps)');

const harness = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  COUNTRY_CATEGORIES,
  COUNTRY_CATEGORY_OVERRIDES,
  countryCategory,
  matchesCountryCategory,
} from ${JSON.stringify(path.join(root, 'src/lib/countryCategories.ts'))};
import {
  COUNTRY_DISPLAY_NAMES,
  COUNTRY_EMBLEMS,
  countryCardTags,
  countryDisplayName,
  countryEmblem,
  shortElectionModeLabel,
} from ${JSON.stringify(path.join(root, 'src/lib/countryMetadata.ts'))};
import {
  CUE_MAX_AXES,
  CUE_SECONDARY_RATIO,
  deriveDecisionCue,
} from ${JSON.stringify(path.join(root, 'src/lib/decisionCues.ts'))};
import {
  filterDecisionHeadline,
  isActiveDecisionHeadline,
  normalizeDecisionHeadline,
} from ${JSON.stringify(path.join(root, 'src/lib/feedDecisionFilter.ts'))};
import {
  HEAVY_SETUP_DISTRICTS,
  HEAVY_SETUP_VOTERS,
  isHeavySetupWork,
} from ${JSON.stringify(path.join(root, 'src/lib/setupWorkload.ts'))};
import { MAX_FEED_ITEMS } from ${JSON.stringify(path.join(root, 'src/types/game.ts'))};

const root = process.env.UI_VERIFY_ROOT;
const countries = JSON.parse(readFileSync(path.join(root, 'public/data/countries.json'), 'utf8'));
const countryKeys = Object.keys(countries);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// 1. Explicit country categories.
const expectedOverrides = {
  'ROMAN EMPIRE 117 AD': 'historical',
  'SOVIET UNION 1925': 'historical',
  'SOVIET UNION 1991': 'historical',
  'YUGOSLAVIA 1990': 'historical',
  SORDLAND: 'fictional',
  'KRESIMIRIA, REPUBLIC OF': 'fictional',
  'AIRSTRIP ONE': 'fictional',
};
assert(JSON.stringify(COUNTRY_CATEGORY_OVERRIDES) === JSON.stringify(expectedOverrides),
  'category overrides should exactly match the agreed historical/fictional list');
assert(countryCategory('FRANCE') === 'modern', 'France should be Modern');
assert(countryCategory('EU') === 'modern', 'EU should be Modern');
assert(countryCategory('ROMAN EMPIRE 117 AD') === 'historical', 'Roman Empire should be Historical');
assert(countryCategory('SOVIET UNION 1925') === 'historical', 'Soviet Union 1925 should be Historical');
assert(countryCategory('SOVIET UNION 1991') === 'historical', 'Soviet Union 1991 should be Historical');
assert(countryCategory('YUGOSLAVIA 1990') === 'historical', 'Yugoslavia 1990 should be Historical');
assert(countryCategory('SORDLAND') === 'fictional', 'Sordland should be Fictional');
assert(countryCategory('KRESIMIRIA, REPUBLIC OF') === 'fictional', 'Kresimiria should be Fictional');
assert(countryCategory('AIRSTRIP ONE') === 'fictional', 'Airstrip One should be Fictional');
assert(countryCategory('UK') === 'modern', 'UK should be Modern');
assert(COUNTRY_CATEGORIES.map(category => category.id).join(',') === 'all,modern,historical,fictional',
  'category tabs should be All, Modern, Historical, Fictional in order');
assert(matchesCountryCategory('FRANCE', 'all') && matchesCountryCategory('FRANCE', 'modern')
  && !matchesCountryCategory('FRANCE', 'historical'), 'category filter matching should respect all/modern');
for (const key of countryKeys) {
  const expected = expectedOverrides[key] ?? 'modern';
  assert(countryCategory(key) === expected, 'unexpected category for ' + key);
}

// 2. Every shipped country has display and emblem metadata, and card tags are factual.
for (const key of countryKeys) {
  assert(typeof COUNTRY_DISPLAY_NAMES[key] === 'string' && COUNTRY_DISPLAY_NAMES[key].length > 0,
    'missing display name for ' + key);
  assert(typeof countryDisplayName(key) === 'string' && countryDisplayName(key).length > 0,
    'empty display name for ' + key);
  const emblem = countryEmblem(key);
  assert(emblem && emblem.short.length >= 1 && emblem.short.length <= 4, 'invalid emblem code for ' + key);
  assert(/^#[0-9a-f]{6}$/i.test(emblem.bg) && /^#[0-9a-f]{6}$/i.test(emblem.fg) && /^#[0-9a-f]{6}$/i.test(emblem.accent),
    'emblem colours must be six-digit hex for ' + key);
  assert(COUNTRY_EMBLEMS[key], 'missing explicit emblem entry for ' + key);
}
const franceTags = countryCardTags('FRANCE');
assert(franceTags.category === 'modern' && franceTags.system.includes('FPTP')
  && franceTags.presidential && franceTags.hasMap && franceTags.districtCount === 577,
  'France tags should report Modern, FPTP, Presidential, Map (577)');
const estoniaTags = countryCardTags('ESTONIA');
assert(!estoniaTags.presidential && !estoniaTags.hasMap && estoniaTags.system === 'National PR',
  'Estonia tags should report National PR and no presidential/map tags');
const sordlandTags = countryCardTags('SORDLAND');
assert(sordlandTags.category === 'fictional' && sordlandTags.system === 'National PR',
  'Sordland tags should report Fictional and National PR');
assert(shortElectionModeLabel('FRANCE', 'district-fptp') === 'FPTP', 'short mode label for FPTP');
assert(shortElectionModeLabel('UNKNOWN', 'national-pr') === 'National PR', 'short mode label fallback');

// 3. Decision axis cues stay qualitative and honest about multi-axis choices.
assert(deriveDecisionCue({}) === null, 'empty effect should produce no cue');
assert(deriveDecisionCue(null) === null, 'null effect should produce no cue');
assert(deriveDecisionCue(undefined) === null, 'undefined effect should produce no cue');
const single = deriveDecisionCue({ prog_cons: -6 });
assert(single && single.label === 'Leans progressive' && single.axes.length === 1
  && single.axes[0].axis === 'prog_cons' && single.axes[0].direction === -1,
  'single negative progressive effect should cue Leans progressive');
const singlePositive = deriveDecisionCue({ pac_mil: 9 });
assert(singlePositive && singlePositive.label === 'Leans security-minded',
  'positive security effect should use the qualitative security-minded label');
const balanced = deriveDecisionCue({ prog_cons: 4, auth_ana: -5 });
assert(balanced && balanced.axes.length === 2 && balanced.label === 'Leans authoritarian and conservative',
  'split effects should include both dominant axes honestly, strongest first');
const dominant = deriveDecisionCue({ soc_cap: 10, rel_sec: -2 });
assert(dominant && dominant.axes.length === 1 && dominant.label === 'Leans economically right',
  'a clearly dominant axis should not be diluted by minor axes');
const tie = deriveDecisionCue({ env_eco: -4, nat_glob: -4 });
assert(tie && tie.axes.map(axis => axis.axis).join(',') === 'nat_glob,env_eco',
  'ties should follow VALUES order');
const capped = deriveDecisionCue({ prog_cons: 8, nat_glob: 8, env_eco: 8, soc_cap: 8 });
assert(capped && capped.axes.length === CUE_MAX_AXES, 'cue should cap included axes');
const label = deriveDecisionCue({ prog_cons: 8, nat_glob: -8, env_eco: 8 })?.label ?? '';
assert(!/\\d/.test(label), 'cue labels must not expose numeric values');
assert(CUE_SECONDARY_RATIO === 0.5, 'secondary axis ratio should remain documented');
assert(deriveDecisionCue({ prog_cons: 1 }).axes[0].lean === 'conservative',
  'positive prog_cons should be conservative');
assert(deriveDecisionCue({ nat_glob: 1 }).axes[0].lean === 'globalist', 'positive nat_glob should be globalist');
assert(deriveDecisionCue({ env_eco: 1 }).axes[0].lean === 'pro-growth', 'positive env_eco should be pro-growth');
assert(deriveDecisionCue({ soc_cap: -1 }).axes[0].lean === 'economically left',
  'negative soc_cap should be economically left');
assert(deriveDecisionCue({ pac_mil: -1 }).axes[0].lean === 'pacifist', 'negative pac_mil should be pacifist');
assert(deriveDecisionCue({ auth_ana: 1 }).axes[0].lean === 'libertarian', 'positive auth_ana should be libertarian');
assert(deriveDecisionCue({ rel_sec: 1 }).axes[0].lean === 'secular', 'positive rel_sec should be secular');

// 4. Active decision headline filtering (presentation-only, no mutation).
const event = { title: 'DECISIVE CLASH: NATIONAL DEBATE REVEALED', description: '', choices: [] };
const eventItem = { id: 'event-DECISIVE CLASH: NATIONAL DEBATE REVEALED', text: event.title, priority: 'high', category: 'event' };
const secondary = { id: 'story-2', text: 'Paris Match: Campaign braces for a bruising debate night', priority: 'high', category: 'story', paperName: 'Paris Match' };
const secondary2 = { id: 'story-3', text: 'La Croix: Bishops urge voters to weigh policy carefully', priority: 'medium', category: 'story', paperName: 'La Croix' };
const unrelated = { id: 'poll-1', text: 'Party leads national poll', priority: 'medium', category: 'polling' };
const feed = [eventItem, secondary, secondary2, unrelated];
const filtered = filterDecisionHeadline(feed, event, { source: 'random' });
assert(filtered.length === 3 && filtered[0] === secondary && filtered[1] === secondary2 && filtered[2] === unrelated,
  'filter should remove only the matching decision headline and preserve secondary coverage order');
assert(feed.length === 4 && feed[0] === eventItem, 'filter must not mutate the source feed');
assert(filterDecisionHeadline(feed, null, null).length === 4, 'no pending event should leave feed untouched');
assert(normalizeDecisionHeadline('  Hello, “World”! ') === normalizeDecisionHeadline('hello, "world"'),
  'normalize should fold quotes, spacing and trailing punctuation');
assert(isActiveDecisionHeadline({ ...eventItem, text: 'decisive clash national debate revealed' }, event,
  { source: 'random' }), 'normalized title match should filter event item');
assert(isActiveDecisionHeadline({ ...eventItem, text: 'Different punctuation', id: 'event-' + event.title },
  event, { source: 'random' }), 'event id should match even when punctuation differs');
assert(!isActiveDecisionHeadline(secondary, event, { source: 'random' }),
  'distinct secondary coverage must not be suppressed');
const storyItem = { id: 'story-beat', text: 'New immigration quotas spark protests in Lyon', priority: 'high', category: 'story', storyId: 'border_pressure#4' };
const storyEvent = { title: 'New immigration quotas spark protests in Lyon', description: '', choices: [] };
const storyFiltered = filterDecisionHeadline([storyItem, secondary], storyEvent,
  { source: 'story', storyId: 'border_pressure#4' });
assert(storyFiltered.length === 1 && storyFiltered[0] === secondary,
  'story climax duplicate should be removed by normalized title in its story');
const coalitionWarning = { id: 'party-faction:4:warning', text: 'Party factions clash over Economy', priority: 'critical', category: 'split' };
const factionEvent = { title: 'Party faces a faction revolt over Economy', description: '', choices: [] };
assert(filterDecisionHeadline([coalitionWarning, secondary], factionEvent, { source: 'faction' }).length === 2,
  'faction warning coverage is distinct from the decision title and must stay');
assert(filterDecisionHeadline(feed, event, { source: 'random' }).slice(0, MAX_FEED_ITEMS).length <= MAX_FEED_ITEMS,
  'presentation filter must respect MAX_FEED_ITEMS when the caller slices');

// 5. Workload classification for the busy overlay.
assert(isHeavySetupWork('INDIA', countries.INDIA.pop), 'India should be heavy setup work');
assert(isHeavySetupWork('CHINA', countries.CHINA.pop), 'China should be heavy setup work');
assert(isHeavySetupWork('FRANCE', countries.FRANCE.pop), 'France should be heavy setup work');
assert(isHeavySetupWork('SOUTH KOREA', countries['SOUTH KOREA'].pop),
  'district-heavy countries should be heavy even with a small electorate');
assert(!isHeavySetupWork('ESTONIA', countries.ESTONIA.pop), 'Estonia should skip the busy overlay');
assert(!isHeavySetupWork('ISRAEL', countries.ISRAEL.pop), 'Israel should skip the busy overlay');
assert(HEAVY_SETUP_VOTERS > 0 && HEAVY_SETUP_DISTRICTS > 0, 'workload thresholds should be positive');

console.log('UI helper verification');
console.log('  Country categories: explicit historical/fictional overrides, modern default for all others');
console.log('  Country metadata: display names, emblems and factual card tags for every shipped country');
console.log('  Decision cues: single/multi-axis qualitative labels, thresholding, no numeric leakage');
console.log('  Feed filter: decision duplicate removed, secondary coverage preserved, no mutation');
console.log('  Busy overlay workload: India/China/France/district-heavy countries flag as heavy');
console.log('Assertions passed.');
`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-verify-'));
try {
  const entry = path.join(tempDir, 'verify-ui-helpers.ts');
  const bundle = path.join(tempDir, 'verify-ui-helpers.mjs');
  fs.writeFileSync(entry, harness);
  execFileSync(esbuild, [
    entry,
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--define:import.meta.env={"VITE_ANALYTICS_URL":""}',
    `--outfile=${bundle}`,
    `--alias:@=${path.join(root, 'src')}`,
  ], { cwd: root, stdio: 'pipe' });
  execFileSync(process.execPath, [bundle], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, UI_VERIFY_ROOT: root },
  });
} catch (error) {
  if (error?.status) process.exitCode = error.status;
  else {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
