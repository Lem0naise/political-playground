// Verification for 8.3a + 8.3b engine overhaul:
// - Stratified individual district voters + Rao-Blackwellized district tallies
// - Regional effect isolation & exact district-to-national vote reconciliation
// - Persistent Fundamentals (Economy / Services / Security) + FundamentalsModifiers hook
// - 3-channel valence (Momentum, Trust + U-turn penalty, Governing Record)
// - Wlezien thermostatic mood pull & coalition incompatibility/approval pressure
// - Qualitative UI helpers (valenceSignals, fundamentalsIndicators, U-turn receipt)
// - Save round-trip & backward compatibility with legacy saves
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({
  stdin: {
    contents: `
      export * from './src/lib/fundamentals';
      export * from './src/lib/ballotContext';
      export * from './src/lib/gameEngine';
      export { evolveApproval } from './src/lib/roleEngine';
      export { reviewCoalition } from './src/lib/coalitionStability';
      export { allocateDistrictSeats } from './src/lib/electoralSystems';
      export { loadCountryMap, getCountryDistrictsForMode } from './src/lib/districts';
      export { valenceSignals, fundamentalsIndicators, buildDecisionFeedback } from './src/lib/campaignClarity';
      export { normalizeGameState } from './src/lib/saveManager';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  define: { 'import.meta.env': '{}' },
});

const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
  createRequire(import.meta.url),
  mod,
  mod.exports,
);

const {
  createDefaultFundamentals,
  advanceFundamentals,
  fundamentalsComposite,
  fundamentalsApprovalFeedback,
  advanceValenceChannels,
  applyAxisHistoryAndUTurn,
  initElectorate,
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  applyEventEffect,
  applyThermostaticMomentum,
  resetEngineState,
  getEngineState,
  evolveApproval,
  reviewCoalition,
  allocateDistrictSeats,
  loadCountryMap,
  getCountryDistrictsForMode,
  valenceSignals,
  fundamentalsIndicators,
  buildDecisionFeedback,
  normalizeGameState,
} = mod.exports;

// Deterministic PRNG for reproducible tests
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const countries = JSON.parse(fs.readFileSync('public/data/countries.json', 'utf8'));
const parties = JSON.parse(fs.readFileSync('public/data/parties.json', 'utf8'));

// 1. Fundamentals: trend pressure, extensible modifiers, and approval equilibrium
{
  const start = createDefaultFundamentals();
  assert.deepEqual(start, { economy: 50, services: 50, security: 50 });

  // Negative trends push economy/services down
  let f = start;
  const rand = seededRandom(42);
  for (let w = 0; w < 12; w++) {
    f = advanceFundamentals(f, [{ valueKey: 'soc_cap', direction: -1 }, { valueKey: 'pac_mil', direction: 1 }], undefined, rand);
  }
  assert.ok(f.economy < 48, `Expected economy drop under downturn, got ${f.economy}`);
  assert.ok(f.services < 47, `Expected services drop under downturn, got ${f.services}`);
  assert.ok(f.security < 44, `Expected security drop under conflict trend, got ${f.security}`);
  assert.ok(fundamentalsComposite(f) < -3);

  // Extensible FundamentalsModifiers (future economic simulator hook) push cleanly
  const boosted = advanceFundamentals(start, [], { economy: 2.0, services: 1.5, security: -1.0 }, () => 0.5);
  assert.equal(boosted.economy, 52);
  assert.equal(boosted.services, 51.5);
  assert.equal(boosted.security, 49);

  // Approval equilibrium responds to fundamentals
  const goodFb = fundamentalsApprovalFeedback(50, { economy: 70, services: 65, security: 60 });
  const badFb = fundamentalsApprovalFeedback(50, { economy: 30, services: 35, security: 40 });
  assert.ok(goodFb.target > 58 && goodFb.meanReversion > 0);
  assert.ok(badFb.target < 42 && badFb.meanReversion < 0);
  const evGood = evolveApproval(50, 5, 0, () => 0.5, { economy: 70, services: 65, security: 60 });
  const evBad = evolveApproval(50, 5, 0, () => 0.5, { economy: 30, services: 35, security: 40 });
  assert.ok(evGood.approval > evBad.approval + 1.0);
}

// 2. 3-channel valence: Trust U-turn penalty, Governing Record, qualitative chips, decision receipt
{
  const cand = createCandidate(1, 'Leader', 'Party A', 0, 0, 0, 0, 0, 0, 0, '#123456');
  cand.is_player = true;
  // First shift: +12 on soc_cap (no U-turn yet)
  const firstPenalty = applyAxisHistoryAndUTurn(cand, { soc_cap: 12 }, 5);
  assert.equal(firstPenalty, 0);
  assert.equal(cand.trust ?? 0, 0);

  // Reversal within 16 weeks: -12 on soc_cap -> triggers Trust penalty!
  const uturnPenalty = applyAxisHistoryAndUTurn(cand, { soc_cap: -12 }, 9);
  assert.ok(uturnPenalty <= -60, `Expected meaningful U-turn trust penalty, got ${uturnPenalty}`);
  assert.equal(cand.trust, uturnPenalty);

  // applyEventEffect integrates U-turn penalty when currentWeek is passed
  const cand2 = createCandidate(2, 'Leader 2', 'Party B', 0, 0, 0, 0, 0, 0, 0, '#654321');
  cand2.is_player = true;
  const origRand = Math.random;
  Math.random = () => 0.5;
  try {
    applyEventEffect(cand2, { prog_cons: 15 }, 10, [], 10, 4);
    const prevCand2 = { ...cand2, vals: [...cand2.vals] };
    const res = applyEventEffect(cand2, { prog_cons: -15 }, 10, [], 10, 10);
    assert.ok(res.trustPenalty <= -60);
    const receipt = buildDecisionFeedback(
      { currentPoll: 10, playerCandidate: prevCand2, candidates: [prevCand2], incumbentGovernment: [] },
      { currentPoll: 10, playerCandidate: cand2, candidates: [cand2], incumbentGovernment: [] },
      'Reverse position',
      { text: 'Reverse position', effect: { prog_cons: -15 }, boost: 10 },
    );
    assert.ok(receipt.signals.some(s => s.label === 'Trust ▼ · U-turn'), `Expected U-turn receipt chip, got ${JSON.stringify(receipt.signals)}`);
  } finally {
    Math.random = origRand;
  }

  // Governing Record grows under strong fundamentals and decays out of office
  const govCand = createCandidate(3, 'PM', 'Gov Party', 0, 0, 0, 0, 0, 0, 0, '#112233');
  const oppCand = createCandidate(4, 'Opp', 'Opp Party', 0, 0, 0, 0, 0, 0, 0, '#332211');
  oppCand.record = 100;
  for (let w = 0; w < 10; w++) {
    advanceValenceChannels([govCand, oppCand], ['Gov Party'], { economy: 72, services: 68, security: 65 });
  }
  assert.ok((govCand.record ?? 0) > 120, `Expected strong governing record, got ${govCand.record}`);
  assert.ok((oppCand.record ?? 0) < 75, `Expected out-of-office record decay, got ${oppCand.record}`);
  assert.deepEqual(valenceSignals(govCand), [{ label: 'Strong record', tone: 'positive' }]);
  assert.deepEqual(valenceSignals({ trust: -150, record: 0 }), [{ label: 'Low trust', tone: 'negative' }]);
  assert.deepEqual(valenceSignals({ trust: 40, record: -50 }), []);

  // Fundamentals 3-bar UI descriptor
  const bars = fundamentalsIndicators(
    { economy: 62, services: 49, security: 38 },
    { economy: 60, services: 49, security: 40 },
  );
  assert.equal(bars.length, 3);
  assert.equal(bars[0].level, 'secure');
  assert.equal(bars[0].trend, 'up');
  assert.equal(bars[1].level, 'neutral');
  assert.equal(bars[1].trend, 'flat');
  assert.equal(bars[2].level, 'danger');
  assert.equal(bars[2].trend, 'down');
}

// 3. Wlezien thermostatic momentum + coalition chronic pressure
{
  const leftGov = [createCandidate(1, 'L', 'Left', -70, -60, -60, -70, -50, 0, 50)];
  const mom = applyThermostaticMomentum({}, leftGov);
  assert.ok((mom.prog_cons ?? 0) > 0, 'Thermostatic pull should oppose negative government stance');
  assert.ok((mom.soc_cap ?? 0) > 0);

  const c1 = createCandidate(1, 'A', 'Party A', -80, -80, -80, -80, -80, -80, -80);
  const c2 = createCandidate(2, 'B', 'Party B', 80, 80, 80, 80, 80, 80, 80);
  const rev = reviewCoalition({
    candidates: [c1, c2],
    incumbentGovernment: ['Party A', 'Party B'],
    governmentApproval: 32,
    coalitionTension: { 'Party B': 5 },
  }, [c1, c2], () => 0.99);
  assert.ok(rev.tension['Party B'] > 5, `Incompatible unpopular coalition should accumulate tension, got ${rev.tension['Party B']}`);
}

// 4. UK stratified district voters, exact reconciliation, and regional effect isolation
{
  const origRand = Math.random;
  Math.random = seededRandom(2026);
  try {
    resetEngineState();
    const uk = countries.UK;
    const ukParties = parties.UK.map((p, i) =>
      createCandidate(i + 1, p.name, p.party, p.prog_cons, p.nat_glob, p.env_eco, p.soc_cap, p.pac_mil, p.auth_ana, p.rel_sec, p.colour, p.swing, p.nascent_penalty, p.scope, p.coalition),
    );
    await loadCountryMap('UK');
    const cfg = getCountryDistrictsForMode('UK', 'district-fptp');
    const data = initElectorate(uk);
    assignVoterDistricts('UK', uk, cfg);
    const engine = getEngineState();
    const populatedDistricts = new Set(engine.voterDistricts);
    assert.equal(populatedDistricts.size, cfg.districts.length, 'Every UK constituency must have >= 1 individual voter');

    // Baseline poll (isMock=true for deterministic comparison without random noise)
    const basePoll = conductPoll(data, ukParties, 1, uk, true, undefined, undefined, undefined, cfg);
    assert.ok(basePoll.districtVotes && basePoll.districtVotes.length === cfg.districts.length);

    // Check exact reconciliation between sum(districtVotes) and national poll shares
    const totalDistrictByParty = new Map();
    let totalDistrictAll = 0;
    for (const d of basePoll.districtVotes) {
      for (const [cid, v] of Object.entries(d.votes)) {
        totalDistrictByParty.set(cid, (totalDistrictByParty.get(cid) ?? 0) + v);
        totalDistrictAll += v;
      }
    }
    for (const row of basePoll.results) {
      const distPct = ((totalDistrictByParty.get(String(row.candidate.id)) ?? 0) / totalDistrictAll) * 100;
      assert.ok(Math.abs(distPct - row.percentage) < 0.01, `UK reconcile mismatch for ${row.candidate.party}: dist=${distPct.toFixed(4)} nat=${row.percentage.toFixed(4)}`);
    }

    // Apply strong regional boost to Labour ONLY in Scotland
    const labour = ukParties.find(c => c.party === 'Labour');
    assert.ok(labour);
    const scotPoll = conductPoll(data, ukParties, 1, uk, true, undefined, undefined, undefined, cfg, {
      regionalEffects: {
        Scotland: { Labour: { utility: 450, turnout: 0.04, weeks: 4, source: 'test' } },
      },
    });
    const scotIds = new Set(cfg.districts.filter(d => d.nation === 'Scotland' || d.region === 'Scotland').map(d => d.id));
    const engIds = new Set(cfg.districts.filter(d => d.nation === 'England').map(d => d.id));
    assert.ok(scotIds.size >= 50 && engIds.size >= 500);

    const regionShare = (tallies, ids, cid) => {
      let party = 0;
      let total = 0;
      for (const d of tallies) {
        if (!ids.has(d.districtId)) continue;
        for (const [k, v] of Object.entries(d.votes)) {
          total += v;
          if (k === String(cid)) party += v;
        }
      }
      return total > 0 ? (party / total) * 100 : 0;
    };
    const baseScot = regionShare(basePoll.districtVotes, scotIds, labour.id);
    const boostScot = regionShare(scotPoll.districtVotes, scotIds, labour.id);
    const baseEng = regionShare(basePoll.districtVotes, engIds, labour.id);
    const boostEng = regionShare(scotPoll.districtVotes, engIds, labour.id);
    assert.ok(boostScot - baseScot > 2.0, `Scotland Labour boost too small: ${baseScot.toFixed(2)}% -> ${boostScot.toFixed(2)}%`);
    assert.ok(Math.abs(boostEng - baseEng) < 0.35, `England leaked from Scotland boost: ${baseEng.toFixed(2)}% -> ${boostEng.toFixed(2)}%`);

    // Seat allocation remains exact
    const seats = allocateDistrictSeats('district-fptp', cfg, scotPoll.districtVotes, ukParties);
    assert.equal(seats.totalSeats, 650);
    assert.equal(Object.values(seats.seatsByParty).reduce((s, n) => s + n, 0), 650);
  } finally {
    Math.random = origRand;
  }
}

// 5. Data fixes sanity: Turkey DEM Party & Israel Yesh Atid + Israel pop=9550
{
  assert.equal(countries.ISRAEL.pop, 9550);
  assert.equal(countries.ISRAEL.scale, 1000);
  const dem = parties.TURKEY.find(p => p.party === 'DEM Party');
  assert.equal(dem.nat_glob, 60);
  const yesh = parties.ISRAEL.find(p => p.party === 'Yesh Atid');
  assert.equal(yesh.pac_mil, 40);
}

// 6. Save normalization round-trip (new fields + legacy save compatibility)
{
  const uk = countries.UK;
  const cand = createCandidate(1, 'Leader', 'Labour', -20, 10, -10, -20, 0, 10, 20, '#E4003B');
  cand.is_player = true;
  cand.trust = -145;
  cand.record = 210;
  cand.recentAxisHistory = { soc_cap: { week: 4, delta: -12 } };
  const rawSave = {
    country: 'UK',
    countryData: uk,
    candidates: [cand],
    playerCandidate: cand,
    currentPoll: 8,
    totalPolls: 52,
    phase: 'campaign',
    fundamentals: { economy: 61, services: 44, security: 52 },
    previousFundamentals: { economy: 59, services: 45, security: 52 },
    fundamentalsModifiers: { economy: 0.5 },
    regionalEffects: {
      Scotland: { Labour: { utility: 180, turnout: 0.025, weeks: 10, source: 'mayor' } },
      Expired: { Labour: { utility: 100, weeks: 0 } },
    },
  };
  const norm = normalizeGameState(rawSave);
  assert.ok(norm);
  assert.deepEqual(norm.fundamentals, { economy: 61, services: 44, security: 52 });
  assert.deepEqual(norm.fundamentalsModifiers, { economy: 0.5 });
  assert.equal(norm.regionalEffects.Scotland.Labour.utility, 180);
  assert.equal(norm.regionalEffects.Expired, undefined);
  assert.equal(norm.candidates[0].trust, -145);
  assert.equal(norm.candidates[0].record, 210);
  assert.deepEqual(norm.candidates[0].recentAxisHistory, { soc_cap: { week: 4, delta: -12 } });

  // Legacy save without 8.3 fields loads cleanly
  const legacy = normalizeGameState({
    country: 'UK',
    countryData: uk,
    candidates: [createCandidate(1, 'Leader', 'Labour', -20, 10, -10, -20, 0, 10, 20, '#E4003B')],
    currentPoll: 5,
    totalPolls: 52,
    phase: 'campaign',
  });
  assert.ok(legacy);
  assert.equal(legacy.fundamentals, undefined);
  assert.equal(legacy.regionalEffects, undefined);
}

console.log('Engine overhaul verified · stratified districts, regional isolation, fundamentals, 3-channel valence, thermostat, saves');
