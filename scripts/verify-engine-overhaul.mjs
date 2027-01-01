// Verification for 8.3a + 8.3b engine overhaul AND 8.5a strategic campaign actions:
// - Stratified individual district voters + candidate-specific Rao-Blackwellized tallies
// - Same-scope regional isolation (North West vs South East England) & exact reconciliation
// - Narrative region resolution & per-party region/nation effect precedence
// - Zero-turnout group protection & realistic civic participation ceiling
// - Persistent Fundamentals (Economy / Services / Security) + FundamentalsModifiers hook
// - 3-channel valence (Momentum, Trust + cross-term-safe U-turn detection, Governing Record)
// - Wlezien thermostatic momentum (no dead zone at moderate positions) & coalition pressure
// - 8.5a: Leader Traits, Regional Focus ground game, Agenda Setter salience push, Contrast campaigns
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
      export * from './src/lib/campaignStrategy';
      export * from './src/lib/governingStrategy';
      export * from './src/lib/gameEngine';
      export { evolveApproval, governingFatiguePerWeek, advancePartyApproval, pollingApprovalTargetShift, governmentContinuity } from './src/lib/roleEngine';
      export { reviewCoalition, applyPolicyCoalitionTension, coalitionBallotUtility } from './src/lib/coalitionStability';
      export { allocateDistrictSeats } from './src/lib/electoralSystems';
      export { loadCountryMap, getCountryDistrictsForMode } from './src/lib/districts';
      export { valenceSignals, fundamentalsIndicators, issueOwnershipSignals, buildDecisionFeedback } from './src/lib/campaignClarity';
      export { normalizeGameState } from './src/lib/saveManager';
      export { campaignWeekAt } from './src/lib/campaignCalendar';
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
  computeGoverningFundamentalsNudge,
  applyFundamentalsDelta,
  mergeFundamentalsModifiers,
  decayFundamentalsModifiers,
  fundamentalsCrossingNews,
  buildDistrictLocalTables,
  resolveDistrictRegionKey,
  assignLeaderTrait,
  resolveLeaderTrait,
  availableCampaignRegions,
  eligibleCampaignRegions,
  regionalFocusEffect,
  mergeRegionalFocusIntoEffects,
  createAgendaCampaign,
  agendaFocusForPoll,
  agendaAxisOptions,
  tickAgendaState,
  assessContrastRisk,
  recommendedContrastAxis,
  createContrastCampaign,
  reconcileContrastCampaign,
  advanceContrastCampaign,
  effectiveFundamentalsModifiers,
  priorityCoalitionDelta,
  chooseAiGoverningPriority,
  advanceIssueOwnership,
  recordIssueOwnershipAction,
  scaleOwnership,
  mergeOwnership,
  issueOwnershipUtility,
  assessNoConfidenceMotion,
  resolveNoConfidenceMotion,
  initElectorate,
  assignVoterDistricts,
  conductPoll,
  createCandidate,
  executePartyMerger,
  applyEventEffect,
  applyThermostaticMomentum,
  decayTrendMomentum,
  lifecycleRegime,
  aiPartySplitProfile,
  checkForPartyDissolution,
  resetEngineState,
  getEngineState,
  evolveApproval,
  governingFatiguePerWeek,
  advancePartyApproval,
  pollingApprovalTargetShift,
  governmentContinuity,
  reviewCoalition,
  applyPolicyCoalitionTension,
  coalitionBallotUtility,
  allocateDistrictSeats,
  loadCountryMap,
  getCountryDistrictsForMode,
  valenceSignals,
  fundamentalsIndicators,
  issueOwnershipSignals,
  buildDecisionFeedback,
  normalizeGameState,
  campaignWeekAt,
} = mod.exports;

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

  let f = start;
  const rand = seededRandom(42);
  for (let w = 0; w < 12; w++) {
    f = advanceFundamentals(f, [{ valueKey: 'soc_cap', direction: -1 }, { valueKey: 'pac_mil', direction: 1 }], undefined, rand);
  }
  assert.ok(f.economy < 48 && f.services < 47 && f.security < 44);
  assert.ok(fundamentalsComposite(f) < -3);

  const boosted = advanceFundamentals(start, [], { economy: 2.0, services: 1.5, security: -1.0 }, () => 0.5);
  assert.equal(boosted.economy, 52);
  assert.equal(boosted.services, 51.5);
  assert.equal(boosted.security, 49);

  const goodFb = fundamentalsApprovalFeedback(50, { economy: 70, services: 65, security: 60 });
  const badFb = fundamentalsApprovalFeedback(50, { economy: 30, services: 35, security: 40 });
  assert.ok(goodFb.target > 58 && badFb.target < 42);
  const evGood = evolveApproval(50, 5, 1, () => 0.5, { economy: 70, services: 65, security: 60 });
  const evBad = evolveApproval(50, 5, 1, () => 0.5, { economy: 30, services: 35, security: 40 });
  assert.ok(evGood.approval > evBad.approval + 1.1);
}

// 2. 3-channel valence & cross-term-safe U-turn detection
{
  const cand = createCandidate(1, 'Leader', 'Party A', 0, 0, 0, 0, 0, 0, 0, '#123456');
  cand.is_player = true;
  assert.equal(applyAxisHistoryAndUTurn(cand, { soc_cap: 12 }, 5), 0);
  const uturnPenalty = applyAxisHistoryAndUTurn(cand, { soc_cap: -12 }, 9);
  assert.ok(uturnPenalty <= -60);

  // Cross-term safety: week 40 of term 1 (abs 40) vs week 3 of term 2 (abs 55 -> age 15; abs 60 -> age 20 > 16)
  // Negative age (e.g. legacy term-relative week 40 followed by week 3) MUST NOT falsely trigger!
  const crossCand = createCandidate(9, 'Leader X', 'Party X', 0, 0, 0, 0, 0, 0, 0, '#111111');
  applyAxisHistoryAndUTurn(crossCand, { prog_cons: 14 }, 40);
  assert.equal(applyAxisHistoryAndUTurn(crossCand, { prog_cons: -14 }, 3), 0, 'Negative age must not trigger U-turn');
  assert.equal(applyAxisHistoryAndUTurn(crossCand, { prog_cons: 14 }, campaignWeekAt(52, 8)), 0);

  const cand2 = createCandidate(2, 'Leader 2', 'Party B', 0, 0, 0, 0, 0, 0, 0, '#654321');
  cand2.is_player = true;
  const origRand = Math.random;
  Math.random = () => 0.5;
  try {
    applyEventEffect(cand2, { prog_cons: 15 }, 10, [], 10, 4);
    const prevCand2 = { ...cand2, vals: [...cand2.vals] };
    const res = applyEventEffect(cand2, { prog_cons: -15 }, 10, [], 10, 10);
    assert.ok(res.trustPenalty <= -50);
    const receipt = buildDecisionFeedback(
      { currentPoll: 10, playerCandidate: prevCand2, candidates: [prevCand2], incumbentGovernment: [] },
      { currentPoll: 10, playerCandidate: cand2, candidates: [cand2], incumbentGovernment: [] },
      'Reverse position',
      { text: 'Reverse position', effect: { prog_cons: -15 }, boost: 10 },
    );
    assert.ok(receipt.signals.some(s => s.label === 'Trust ▼ · U-turn'));
  } finally {
    Math.random = origRand;
  }

  const govCand = createCandidate(3, 'PM', 'Gov Party', 0, 0, 0, 0, 0, 0, 0, '#112233');
  const oppCand = createCandidate(4, 'Opp', 'Opp Party', 0, 0, 0, 0, 0, 0, 0, '#332211');
  oppCand.record = 100;
  for (let w = 0; w < 10; w++) {
    advanceValenceChannels([govCand, oppCand], ['Gov Party'], { economy: 72, services: 68, security: 65 });
  }
  assert.ok((govCand.record ?? 0) > 120);
  assert.ok((oppCand.record ?? 0) < 75);
  assert.deepEqual(valenceSignals(govCand), [{ label: 'Strong record', tone: 'positive' }]);
  assert.deepEqual(valenceSignals({ trust: -150, record: 0 }), [{ label: 'Low trust', tone: 'negative' }]);

  const bars = fundamentalsIndicators(
    { economy: 62, services: 49, security: 38 },
    { economy: 60, services: 49, security: 40 },
  );
  assert.equal(bars.length, 3);
  assert.equal(bars[0].level, 'secure');
  assert.equal(bars[2].trend, 'down');
}

// 3. Wlezien thermostatic momentum (no dead zone at moderate +65!) + coalition chronic pressure
{
  const modGov = [createCandidate(1, 'M', 'Moderate Right', 65, 65, 65, 65, 0, 0, 0)];
  let mom = {};
  for (let w = 0; w < 20; w++) {
    mom = decayTrendMomentum(mom);
    mom = applyThermostaticMomentum(mom, modGov);
  }
  assert.ok((mom.prog_cons ?? 0) < -0.35, `Expected moderate government (+65) to accumulate negative thermostat momentum, got ${mom.prog_cons}`);

  const c1 = createCandidate(1, 'A', 'Party A', -80, -80, -80, -80, -80, -80, -80);
  const c2 = createCandidate(2, 'B', 'Party B', 80, 80, 80, 80, 80, 80, 80);
  const rev = reviewCoalition({
    candidates: [c1, c2],
    incumbentGovernment: ['Party A', 'Party B'],
    governmentApproval: 32,
    coalitionTension: { 'Party B': 5 },
  }, [c1, c2], () => 0.99);
  assert.ok(rev.tension['Party B'] > 5);
  const crisisLead = { ...c1, base_utility_modifier: -900 };
  const crisisRev = reviewCoalition({
    candidates: [crisisLead, c2],
    incumbentGovernment: ['Party A', 'Party B'],
    governmentApproval: 45,
    coalitionTension: { 'Party B': 12 },
  }, [crisisLead, c2], () => 0.2);
  assert.equal(crisisRev.brink, 'Party B',
    'A collapsing lead party should make its junior partner more likely to walk out');
}

// 4. UK stratified district voters, SAME-SCOPE regional isolation (North West vs South East England),
//    per-party region/nation precedence, exact reconciliation, and realistic turnout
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
    assert.equal(new Set(engine.voterDistricts).size, cfg.districts.length);

    // Check per-party region/nation precedence: Party A region effect must not hide Party B nation effect
    const localTbl = buildDistrictLocalTables(cfg, ukParties, {
      'North West': { Labour: { utility: 200, turnout: 0.02, weeks: 3 } },
      England: { Conservatives: { utility: 150, turnout: 0.01, weeks: 3 } },
    }, true);
    const nwIdx = cfg.districts.findIndex(d => d.region === 'North West');
    const labIdx = ukParties.findIndex(c => c.party === 'Labour');
    const conIdx = ukParties.findIndex(c => c.party === 'Conservatives');
    assert.ok(nwIdx >= 0 && labIdx >= 0 && conIdx >= 0);
    const baseTbl = buildDistrictLocalTables(cfg, ukParties, undefined, true);
    assert.ok(localTbl.utility[nwIdx * ukParties.length + labIdx] - baseTbl.utility[nwIdx * ukParties.length + labIdx] > 190);
    assert.ok(localTbl.utility[nwIdx * ukParties.length + conIdx] - baseTbl.utility[nwIdx * ukParties.length + conIdx] > 140);
    assert.equal(resolveDistrictRegionKey('north west', cfg), 'North West');

    // Paired deterministic RNG runs for same-scope isolation: boost North West, verify South East stays steady!
    Math.random = seededRandom(9991);
    const basePoll = conductPoll(data, ukParties, 1, uk, true, undefined, undefined, undefined, cfg);
    const totalVotes = basePoll.results.reduce((s, r) => s + r.votes, 0);
    const ukTurnout = (totalVotes / uk.pop) * 100;
    assert.ok(ukTurnout >= 55 && ukTurnout <= 72, `Expected realistic UK turnout (55-72%), got ${ukTurnout.toFixed(1)}%`);

    // Exact district-to-national reconciliation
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
      assert.ok(Math.abs(distPct - row.percentage) < 0.01);
    }

    const labour = ukParties.find(c => c.party === 'Labour');
    Math.random = seededRandom(9991);
    const nwPoll = conductPoll(data, ukParties, 1, uk, true, undefined, undefined, undefined, cfg, {
      regionalEffects: {
        'North West': { Labour: { utility: 450, turnout: 0.05, weeks: 4 } },
      },
    });
    const nwIds = new Set(cfg.districts.filter(d => d.region === 'North West').map(d => d.id));
    const seIds = new Set(cfg.districts.filter(d => d.region === 'South East').map(d => d.id));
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
    const baseNW = regionShare(basePoll.districtVotes, nwIds, labour.id);
    const boostNW = regionShare(nwPoll.districtVotes, nwIds, labour.id);
    const baseSE = regionShare(basePoll.districtVotes, seIds, labour.id);
    const boostSE = regionShare(nwPoll.districtVotes, seIds, labour.id);
    assert.ok(boostNW - baseNW > 2.0, `North West boost too small: ${baseNW.toFixed(2)}% -> ${boostNW.toFixed(2)}%`);
    assert.ok(Math.abs(boostSE - baseSE) < 0.35, `Same-scope South East leaked from North West boost: ${baseSE.toFixed(2)}% -> ${boostSE.toFixed(2)}%`);

    const seats = allocateDistrictSeats('district-fptp', cfg, nwPoll.districtVotes, ukParties);
    assert.equal(seats.totalSeats, 650);
  } finally {
    Math.random = origRand;
  }
}

// 5. 8.5a Strategy mechanics: Leader Traits, Regional Focus, Agenda Setter, Contrast Campaign
{
  const t1 = assignLeaderTrait('Keir Starmer', 'Labour');
  assert.equal(t1, assignLeaderTrait('Keir Starmer', 'Labour'), 'Leader trait must be deterministic');
  const comm = createCandidate(10, 'Comm', 'Party C', 0, 0, 0, 20, 0, 0, 0, '#123456');
  comm.is_player = true;
  comm.leaderTrait = 'communicator';
  assert.equal(resolveLeaderTrait(comm).agendaStrength, 1.25);

  const ukRegions = availableCampaignRegions('UK', 'district-fptp');
  assert.ok(ukRegions.includes('Scotland') && ukRegions.includes('North West'));

  const eff1 = regionalFocusEffect({ region: 'Scotland', weeksActive: 0 }, comm);
  const eff4 = regionalFocusEffect({ region: 'Scotland', weeksActive: 4 }, comm);
  assert.ok(eff4.utility > eff1.utility, 'Regional focus should ramp over early weeks');
  const merged = mergeRegionalFocusIntoEffects(undefined, { region: 'Scotland', weeksActive: 2 }, comm);
  assert.ok(merged.Scotland['Party C'].utility > 150);

  const ag = createAgendaCampaign('soc_cap');
  const agFocus = agendaFocusForPoll(ag, comm);
  assert.equal(agFocus.axis, 'soc_cap');
  assert.ok(agFocus.strength > 0.5, 'Communicator should amplify agenda push');
  const ticked = tickAgendaState(ag, 6);
  assert.equal(ticked.agendaCampaign.weeksRemaining, 3);
  assert.equal(ticked.agendaCooldown, 5);

  const rival = createCandidate(11, 'Rival', 'Rival Party', 0, 0, 0, -70, 0, 0, 0, '#654321');
  const opts = agendaAxisOptions({
    countryData: { vals: { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 15, pac_mil: 0, auth_ana: 0, rel_sec: 0 } },
    candidates: [comm, rival],
    playerCandidate: comm,
  });
  assert.equal(opts.find(o => o.axis === 'soc_cap').fit, 'favourable');

  const recAxis = recommendedContrastAxis(comm, rival, { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 15, pac_mil: 0, auth_ana: 0, rel_sec: 0 });
  assert.equal(recAxis, 'soc_cap');
  const contrast = createContrastCampaign(rival, 'soc_cap');
  const step = advanceContrastCampaign(
    { contrastCampaign: contrast, contrastCooldown: 8, governmentApproval: 38, incumbentGovernment: ['Rival Party'] },
    [comm, rival],
    5,
    () => 0.9,
  );
  assert.ok((rival.base_utility_modifier ?? 0) <= -150, `Expected strong contrast hit on unpopular rival, got ${rival.base_utility_modifier}`);
  assert.ok((rival.trust ?? 0) < 0);
  assert.equal(step.contrastCampaign.weeksRemaining, 2);

  // Astra regression checks:
  // 1) Presidential races can focus state/region units; unscoped national-PR cannot pick regions;
  //    scoped party cannot pick ineligible regions.
  const snp = createCandidate(99, 'SNP Leader', 'SNP', -20, -20, -20, -20, 0, 0, 0, '#FDF38E', 0, 0, ['Scotland']);
  snp.is_player = true;
  const ukPresRegions = eligibleCampaignRegions({ country: 'UK', campaignType: 'presidential', electoralSystem: { mode: 'national-pr' }, candidates: [comm], playerCandidate: comm });
  assert.ok(ukPresRegions.length >= 2 && ukPresRegions.includes('Scotland'),
    'Presidential campaigns should expose state/region ground-game units from the base map');
  assert.deepEqual(eligibleCampaignRegions({ country: 'UK', campaignType: 'parliamentary', electoralSystem: { mode: 'national-pr' }, candidates: [comm], playerCandidate: comm }), []);
  assert.deepEqual(eligibleCampaignRegions({ country: 'UK', campaignType: 'parliamentary', electoralSystem: { mode: 'district-fptp' }, candidates: [snp], playerCandidate: snp }), [], 'Single-nation scoped party has <2 eligible regions');

  // 2) Contrast warning & actual backlash agree at high-trust target (trust = 100)
  const highTrustRival = createCandidate(12, 'Trusted', 'Trusted Party', 0, 0, 0, -60, 0, 0, 0, '#abcdef');
  highTrustRival.trust = 100;
  const attacker = createCandidate(13, 'Attacker', 'Attacker Party', 0, 0, 0, 40, 0, 0, 0, '#fedcba');
  attacker.is_player = true;
  assert.equal(assessContrastRisk(attacker, highTrustRival, 'soc_cap').highRisk, true);
  advanceContrastCampaign(
    { contrastCampaign: createContrastCampaign(highTrustRival, 'soc_cap'), contrastCooldown: 8, governmentApproval: 50, incumbentGovernment: [] },
    [attacker, highTrustRival],
    6,
    () => 0.99,
  );
  assert.ok((attacker.trust ?? 0) <= -20, `High-trust target backlash must trigger even after target trust drops (attacker trust=${attacker.trust})`);

  // 3) Contrast reconciliation follows merger successor and cancels dissolved or player-merged targets
  const reconMerged = reconcileContrastCampaign(
    createContrastCampaign(rival, 'soc_cap'),
    [comm, highTrustRival],
    new Map([[rival.id, highTrustRival.id]]),
  );
  assert.equal(reconMerged?.targetId, highTrustRival.id);
  const reconDissolved = reconcileContrastCampaign(
    createContrastCampaign(rival, 'soc_cap'),
    [comm],
    new Map([[rival.id, null]]),
  );
  assert.equal(reconDissolved, null);
  const reconSelf = reconcileContrastCampaign(
    createContrastCampaign(rival, 'soc_cap'),
    [comm],
    new Map([[rival.id, comm.id]]),
  );
  assert.equal(reconSelf, null);
}

// 5b. 8.5b Governing Priorities, Issue Ownership, and Parliamentary No-Confidence Motion
{
  const effMod = effectiveFundamentalsModifiers('growth', { economy: 0.25 });
  assert.equal(effMod.economy, 0.9);
  assert.equal(effMod.services, -0.22);

  const marketPartner = createCandidate(20, 'M', 'Market', 0, 0, 0, 45, 0, 0, 0);
  const leftPartner = createCandidate(21, 'L', 'Left', 0, 0, 0, -50, 0, 0, 0);
  assert.ok(priorityCoalitionDelta('growth', marketPartner) < 0);
  assert.ok(priorityCoalitionDelta('growth', leftPartner) > 0);
  assert.equal(priorityCoalitionDelta('balanced', leftPartner), 0);

  const aiPrio = chooseAiGoverningPriority('balanced', marketPartner, { economy: 55, services: 52, security: 38 });
  assert.equal(aiPrio, 'security', 'AI PM should pivot to shore up sagging security');

  // Small weekly ownership increments accumulate cleanly for both senior & junior partners (no 1.5 dead zone!)
  const sr = createCandidate(220, 'SR', 'Senior', 0, 0, 0, 10, 0, 0, 0);
  const jr = createCandidate(221, 'JR', 'Junior', 0, 0, 0, 10, 0, 0, 0);
  advanceIssueOwnership([sr, jr], ['Senior', 'Junior'], { economy: 55, services: 50, security: 50 }, null, undefined);
  assert.ok((sr.issueOwnership?.soc_cap ?? 0) > 0.5, 'Senior partner must accumulate small weekly ownership');
  assert.ok((jr.issueOwnership?.soc_cap ?? 0) > 0.3, 'Junior partner must accumulate small weekly ownership');

  // Issue ownership accumulates with diminishing returns, amplifies with salience, and drops on U-turn
  const govP = createCandidate(22, 'PM', 'Gov', 0, 0, 0, 10, 0, 0, 0);
  govP.is_player = true;
  const mood = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 15, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
  for (let w = 0; w < 10; w++) {
    advanceIssueOwnership([govP], ['Gov'], { economy: 66, services: 50, security: 50 }, createAgendaCampaign('soc_cap'), mood);
  }
  assert.ok((govP.issueOwnership?.soc_cap ?? 0) >= 30 && (govP.issueOwnership?.soc_cap ?? 0) < 90, `Expected strong bounded Economy ownership, got ${govP.issueOwnership?.soc_cap}`);
  const normalWeights = [1, 1, 1, 1, 1, 1, 1];
  const agendaWeights = [0.9, 0.9, 0.9, 1.6, 0.9, 0.9, 0.9];
  const uNormal = issueOwnershipUtility(govP, normalWeights);
  const uAgenda = issueOwnershipUtility(govP, agendaWeights);
  assert.ok(uAgenda > uNormal * 1.4, `Agenda salience should amplify owned issue utility (${uNormal} -> ${uAgenda})`);
  const ownChips = issueOwnershipSignals(govP, 2);
  assert.ok(ownChips.some(c => c.label === 'Trusted on Economy' && c.tone === 'positive'));

  // Unified merger/split ownership inheritance
  const merged = executePartyMerger([govP, marketPartner], govP, marketPartner, 30, 10, 'United Gov');
  const mergedParty = merged.candidates.find(c => c.party === 'United Gov');
  assert.ok((mergedParty?.issueOwnership?.soc_cap ?? 0) > 20, 'Merged party should inherit vote-weighted ownership');
  assert.ok((scaleOwnership(govP.issueOwnership, 0.8)?.soc_cap ?? 0) > 20);
  assert.ok((mergeOwnership(govP.issueOwnership, 30, { soc_cap: -20 }, 10)?.soc_cap ?? 0) > 10);

  const beforeUTurn = govP.issueOwnership.soc_cap;
  recordIssueOwnershipAction(govP, { soc_cap: -12 }, -90);
  assert.ok(govP.issueOwnership.soc_cap < beforeUTurn - 10, 'U-turn should erode issue ownership');

  // Parliamentary no-confidence motion: respects majority size, seatless guard, C&S sponsor removal, and late-term schedule
  const opp = createCandidate(23, 'Opp', 'Opposition', -20, 0, 0, -20, 0, 0, 0);
  opp.is_player = true;
  const pm = createCandidate(24, 'PM', 'Governing', 20, 0, 0, 20, 0, 0, 0);
  const baseNcState = {
    country: 'UK',
    countryData: countries.UK,
    candidates: [opp, pm],
    playerCandidate: opp,
    pollResults: [{ candidate: opp, votes: 46, percentage: 46 }, { candidate: pm, votes: 54, percentage: 54 }],
    initialPollResults: { Opposition: 46, Governing: 54 },
    previousPollResults: { Opposition: 46, Governing: 54 },
    governmentMandate: { Opposition: 46, Governing: 54 },
    incumbentGovernment: ['Governing'],
    governmentApproval: 52,
    currentPoll: 10,
    totalPolls: 52,
    phase: 'campaign',
    campaignType: 'parliamentary',
    politicalNews: [],
    pendingNews: [],
  };
  assert.equal(assessNoConfidenceMotion(baseNcState).canTable, false);

  // Massive cohesive 75% majority at 30% approval can still be challenged once approval < 36%,
  // but with honest long-shot odds.
  const hugeMaj = assessNoConfidenceMotion({
    ...baseNcState,
    governmentMandate: { Opposition: 25, Governing: 75 },
    governmentApproval: 30,
  });
  assert.equal(hugeMaj.canTable, true, 'Approval under 36% should allow tabling a motion with honest odds');
  assert.equal(hugeMaj.oddsLabel, 'Long shot', 'Massive cohesive 75% majority should be a Long shot');
  assert.ok(hugeMaj.passChance <= 0.1, `Expected <= 10% pass chance against 75% majority, got ${hugeMaj.passChance}`);

  // Seatless party cannot table a motion
  const seatless = assessNoConfidenceMotion({
    ...baseNcState,
    governmentMandate: { Opposition: 0, Governing: 48 },
    governmentApproval: 30,
  });
  assert.equal(seatless.canTable, false, 'Seatless party must not table no-confidence');

  // Thin 54% majority at 28% approval IS vulnerable
  const vulnState = { ...baseNcState, governmentApproval: 28 };
  const vulnAssess = assessNoConfidenceMotion(vulnState);
  assert.equal(vulnAssess.canTable, true);
  assert.equal(vulnAssess.triggersEarlyElection, true);

  // Late-term motion near election day accurately reports caretaker-only (triggersEarlyElection=false)
  const lateAssess = assessNoConfidenceMotion({ ...vulnState, currentPoll: 50, totalPolls: 52 });
  assert.equal(lateAssess.triggersEarlyElection, false);

  const passed = resolveNoConfidenceMotion(vulnState, () => 0.01);
  assert.ok(passed && passed.passed);
  assert.equal(passed.state.incumbentGovernment.length, 0);
  assert.ok(passed.state.governmentCollapse?.reason === 'confidence-lost');
  assert.ok(passed.state.snapElection);

  const failed = resolveNoConfidenceMotion(vulnState, () => 0.99);
  assert.ok(failed && !failed.passed);
  assert.equal(failed.state.governmentApproval, 32);
  assert.equal(failed.state.noConfidenceCooldown, 12);
}

// 6. Save normalization round-trip (8.3 + 8.5a + 8.5b fields + legacy save compatibility)
{
  const uk = countries.UK;
  const cand = createCandidate(1, 'Leader', 'Labour', -20, 10, -10, -20, 0, 10, 20, '#E4003B');
  const rival = createCandidate(2, 'Rival', 'Conservatives', 30, -10, 20, 40, 10, -10, 0, '#0087DC');
  cand.is_player = true;
  cand.leaderTrait = 'statesman';
  cand.trust = -145;
  cand.record = 210;
  cand.recentAxisHistory = { soc_cap: { week: 4, delta: -12 } };
  cand.issueOwnership = { soc_cap: 42, pac_mil: -30 };
  const rawSave = {
    country: 'UK',
    countryData: uk,
    candidates: [cand, rival],
    playerCandidate: cand,
    currentPoll: 8,
    totalPolls: 52,
    phase: 'campaign',
    fundamentals: { economy: 61, services: 44, security: 52 },
    previousFundamentals: { economy: 59, services: 45, security: 52 },
    fundamentalsModifiers: { economy: 0.5 },
    governingPriority: 'growth',
    noConfidenceCooldown: 7,
    weeksInGovernment: 12,
    consecutiveLeadWeeks: 64,
    returningGovernmentBounce: 2,
    regionalEffects: {
      Scotland: { Labour: { utility: 180, turnout: 0.025, weeks: 10, source: 'mayor' } },
      Expired: { Labour: { utility: 100, weeks: 0 } },
    },
    regionalFocus: { region: 'North West', weeksActive: 3 },
    agendaCampaign: { axis: 'soc_cap', weeksRemaining: 2, totalWeeks: 4, strength: 0.5 },
    agendaCooldown: 4,
    contrastCampaign: { targetId: 2, targetParty: 'Conservatives', axis: 'soc_cap', weeksRemaining: 2, totalWeeks: 3 },
    contrastCooldown: 6,
  };
  const norm = normalizeGameState(rawSave);
  assert.ok(norm);
  assert.equal(norm.candidates[0].leaderTrait, 'statesman');
  assert.equal(norm.regionalFocus.region, 'North West');
  assert.equal(norm.regionalFocus.weeksActive, 3);
  assert.equal(norm.regionalFocus.committedRegion, 'North West');
  assert.equal(norm.regionalFocus.committedWeeks, 3);
  assert.equal(norm.agendaCampaign.axis, 'soc_cap');
  assert.equal(norm.agendaCooldown, 4);
  assert.equal(norm.contrastCampaign.targetParty, 'Conservatives');
  assert.equal(norm.contrastCooldown, 6);
  assert.equal(norm.governingPriority, 'growth');
  assert.equal(norm.noConfidenceCooldown, 7);
  assert.equal(norm.weeksInGovernment, 12);
  assert.equal(norm.consecutiveLeadWeeks, 64);
  assert.equal(norm.returningGovernmentBounce, 2);
  assert.deepEqual(norm.candidates[0].issueOwnership, { soc_cap: 42, pac_mil: -30 });
  assert.equal(norm.regionalEffects.Expired, undefined);

  // Self-targeting contrast campaign in tampered save must be dropped
  const tampered = normalizeGameState({
    ...rawSave,
    contrastCampaign: { targetId: 1, targetParty: 'Labour', axis: 'soc_cap', weeksRemaining: 2, totalWeeks: 3 },
  });
  assert.equal(tampered.contrastCampaign, null, 'Save normalization must reject self-targeted contrast');

  const legacy = normalizeGameState({
    country: 'UK',
    countryData: uk,
    candidates: [createCandidate(1, 'Leader', 'Labour', -20, 10, -10, -20, 0, 10, 20, '#E4003B')],
    currentPoll: 5,
    totalPolls: 52,
    phase: 'campaign',
  });
  assert.ok(legacy);
  assert.ok(legacy.candidates[0].leaderTrait, 'Legacy candidate should receive deterministic trait');
  assert.equal(legacy.regionalFocus, null);
  assert.equal(legacy.agendaCampaign, null);
  assert.equal(legacy.contrastCampaign, null);
  assert.equal(legacy.governingPriority, 'balanced');
  assert.equal(legacy.noConfidenceCooldown, 0);
  assert.equal(legacy.consecutiveLeadWeeks, 0);
  assert.equal(legacy.returningGovernmentBounce, 0);
}

// 14. Party lifecycle continuity, thermostat calibration, and multi-term incumbency wear
{
  assert.equal(lifecycleRegime('district-fptp'), 'majoritarian');
  assert.equal(lifecycleRegime('mixed-member-pr'), 'mixed');
  assert.equal(lifecycleRegime('district-pr'), 'pr');

  const stableParty = createCandidate(10, 'L', 'Steady Party', 10, 10, 10, 10, 0, 0, 0);
  const flatHistory = Array.from({ length: 8 }, (_, idx) => ({
    poll: idx + 1,
    percentages: { 'Steady Party': 20 - idx * 0.05 }, // tiny noise dip: 20 -> 19.65
  }));
  const noisy = aiPartySplitProfile(stableParty, flatHistory, 19.5, 'district-fptp', 20);
  assert.equal(noisy.declining, false, 'Tiny noise dip should not count as sustained decline');

  const fallingHistory = Array.from({ length: 8 }, (_, idx) => ({
    poll: idx + 1,
    percentages: { 'Steady Party': 22 - idx * 0.8 },
  }));
  const fptpFalling = aiPartySplitProfile(stableParty, fallingHistory, 15.5, 'district-fptp', 20);
  const prFalling = aiPartySplitProfile(stableParty, fallingHistory, 15.5, 'district-pr', 20);
  assert.equal(fptpFalling.declining, true);
  assert.ok(fptpFalling.chance < prFalling.chance, 'FPTP split chance must be lower than PR');
  assert.equal(
    aiPartySplitProfile({ ...stableParty, splitCooldownUntil: 35 }, fallingHistory, 15.5, 'district-pr', 20).chance,
    0,
    'Per-party split cooldown must suppress back-to-back splits',
  );

  // Dissolution shield while nascent_penalty > 0
  const entrant = { ...createCandidate(11, 'E', 'Fresh Entrant', 0, 0, 0, 0, 0, 0, 0), nascent_penalty: 5000 };
  const rival1 = createCandidate(12, 'R1', 'Big A', -30, 0, 0, 0, 0, 0, 0);
  const rival2 = createCandidate(13, 'R2', 'Big B', 30, 0, 0, 0, 0, 0, 0);
  const lowHist = Array.from({ length: 20 }, (_, idx) => ({
    poll: idx + 1,
    percentages: { 'Fresh Entrant': 1.2, 'Big A': 49, 'Big B': 49 },
  }));
  for (let i = 0; i < 40; i++) {
    const res = checkForPartyDissolution([entrant, rival1, rival2], lowHist, { 'Fresh Entrant': 1.2, 'Big A': 49, 'Big B': 49 });
    assert.equal(res.candidates.length, 3, 'Entrant with active nascent_penalty must be shielded from dissolution');
  }

  // Electorate-relative & share-weighted thermostat
  const alignedGov = [{ ...createCandidate(14, 'G', 'Gov', 45, 0, 0, 0, 0, 0, 0), poll_percentage: 40 }];
  const alignedMom = applyThermostaticMomentum({}, alignedGov, { prog_cons: 45, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 });
  assert.equal(alignedMom.prog_cons, undefined, 'Government aligned with electorate should generate zero thermostat backlash');
  const weightedMom = applyThermostaticMomentum({}, [
    { ...createCandidate(15, 'PM', 'Big Left', -50, 0, 0, 0, 0, 0, 0), poll_percentage: 38 },
    { ...createCandidate(16, 'JR', 'Tiny Right', 50, 0, 0, 0, 0, 0, 0), poll_percentage: 4 },
  ], { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 });
  assert.ok((weightedMom.prog_cons ?? 0) > 0, 'Big Left PM must outweigh tiny Right junior partner in thermostat');

  // Multi-term fatigue curve & equal cabinet co-responsibility
  assert.ok(governingFatiguePerWeek(104) < governingFatiguePerWeek(52));
  assert.ok(governingFatiguePerWeek(156) < governingFatiguePerWeek(104));
  const term1Bounce = evolveApproval(50, 1, 0, () => 0.5, undefined, { consecutiveLeadWeeks: 1, returningBounce: 0 });
  const term2Bounce = evolveApproval(50, 1, 0, () => 0.5, undefined, { consecutiveLeadWeeks: 53, returningBounce: 2 });
  assert.ok(term2Bounce.delta > 0 && term2Bounce.delta < term1Bounce.delta, 'Returning PM should get a smaller bounce than a brand-new honeymoon');
  const pmCand = createCandidate(17, 'PM', 'Lead Party', 0, 0, 0, 0, 0, 0, 0);
  const jrCand = createCandidate(18, 'JR', 'Junior Party', 0, 0, 0, 0, 0, 0, 0);
  const appEffects = advancePartyApproval([pmCand, jrCand], {
    incumbentGovernment: ['Lead Party', 'Junior Party'],
    governmentApproval: 35,
    consecutiveLeadWeeks: 100,
  });
  assert.equal(appEffects.vote.get(18) ?? 0, appEffects.vote.get(17) ?? 0,
    'Coalition partners should carry the same approval effect; junior wear belongs in the ballot association cost');
  const coalitionWeights = { outgoingWeights: { 'Chega!': 30, PSD: 25 }, incomingWeights: { 'Chega!': 30, PSD: 25 } };
  const swappedCoalition = governmentContinuity(['Chega!', 'PSD'], ['PSD', 'Chega!'], coalitionWeights);
  assert.equal(swappedCoalition, 1,
    'Weighted overlap should stay at 1 when the same parties and weights continue with a changed PM');
  const expandedCoalition = governmentContinuity(['Chega!', 'PSD'], ['Chega!', 'PSD', 'IL'], {
    outgoingWeights: { 'Chega!': 30, PSD: 25 },
    incomingWeights: { 'Chega!': 30, PSD: 25, IL: 5 },
  });
  assert.ok(expandedCoalition > 0.9 && expandedCoalition < 1,
    'Adding a small partner should retain continuity in proportion to its lower weight, got ' + expandedCoalition);
  const replacement = governmentContinuity(['Chega!', 'PSD'], ['PSD', 'IL'], {
    outgoingWeights: { 'Chega!': 30, PSD: 25 },
    incomingWeights: { PSD: 25, IL: 25 },
  });
  assert.ok(replacement > 0 && replacement < 0.5,
    'Replacing the larger coalition partner should leave only the genuinely shared weight, got ' + replacement);
  assert.equal(governmentContinuity(['Chega!', 'PSD'], ['PS', 'IL']), 0,
    'A completely new cabinet should have zero continuity');
  const mergedContinuity = governmentContinuity(['Old A', 'Old B'], ['Merged'], {
    outgoingWeights: { 'Old A': 20, 'Old B': 20 },
    incomingWeights: { Merged: 40 },
    successorNames: new Map([['Old A', 'Merged'], ['Old B', 'Merged']]),
  });
  assert.equal(mergedContinuity, 1,
    'A merger of both governing parties into their successor should count as full continuity');
  const freshJunior = coalitionBallotUtility([pmCand, jrCand], ['Lead Party', 'Junior Party'], {
    tenureWeeks: 40,
    partyTenureWeeks: { 'Lead Party': 40, 'Junior Party': 0 },
  });
  assert.ok((freshJunior.get(18) ?? 0) > (freshJunior.get(17) ?? 0),
    'A newly joined junior partner should not inherit the lead party’s full tenure wear');
  const leadWithCrisis = { ...pmCand, base_utility_modifier: -900 };
  const crisisUtility = coalitionBallotUtility([leadWithCrisis, jrCand], ['Lead Party', 'Junior Party'], {
    tenureWeeks: 40,
    partyTenureWeeks: { 'Lead Party': 40, 'Junior Party': 0 },
  });
  assert.ok(Math.abs(crisisUtility.get(18) ?? 0) > 200,
    'A collapsing lead should impose measurable contagion on its cabinet partner');
  const veteranJunior = coalitionBallotUtility([pmCand, jrCand], ['Lead Party', 'Junior Party'], {
    tenureWeeks: 40,
    partyTenureWeeks: { 'Lead Party': 40, 'Junior Party': 40 },
  });
  assert.ok((veteranJunior.get(18) ?? 0) < (freshJunior.get(18) ?? 0),
    'A long-serving junior partner should accumulate more wear than a newly joined one');

  // Bounded polling-gap pull on approval (collapsing gov should lose approval, not rebound toward 50%)
  assert.equal(pollingApprovalTargetShift({ currentShare: 25, baselineShare: 27 }), 0, 'Small polling wobble inside 3pp deadband should not shift approval target');
  const collapseShift = pollingApprovalTargetShift({ currentShare: 12, baselineShare: 27 });
  assert.ok(collapseShift <= -12 && collapseShift >= -18, 'Major polling collapse should pull approval target down within bounded cap');
  const neutralFund = createDefaultFundamentals();
  const collapsingStep = evolveApproval(41, 20, 0, () => 0.5, neutralFund, {
    consecutiveLeadWeeks: 20,
    pollingGap: { currentShare: 12, baselineShare: 27 },
  });
  assert.ok(collapsingStep.delta < 0, 'Government collapsing from 27% to 12% must lose approval at 41% instead of rebounding');
  const extremeShift = pollingApprovalTargetShift({ currentShare: 1, baselineShare: 50 });
  assert.equal(extremeShift, -18, 'Polling-gap approval shift must stay bounded at -18 to avoid unbounded spirals');

  // Governing event & policy fundamentals nudges (symmetric trade-offs + decay)
  const marketCut = computeGoverningFundamentalsNudge({ soc_cap: 20 }, { isPolicy: true });
  assert.ok(marketCut && marketCut.immediate.economy > 0 && marketCut.immediate.services < 0,
    'Market tax-cut policy should boost Economy with a Services trade-off');
  const publicSpend = computeGoverningFundamentalsNudge({ soc_cap: -20 }, { isPolicy: true });
  assert.ok(publicSpend && publicSpend.immediate.services > 0 && publicSpend.immediate.economy < 0,
    'Public investment policy should boost Services with an Economy trade-off');
  const culturalOnly = computeGoverningFundamentalsNudge({ prog_cons: 20, rel_sec: -15 });
  assert.equal(culturalOnly, null, 'Purely cultural/religious choices should not distort Economy/Services/Security');
  const nudgedFund = applyFundamentalsDelta(createDefaultFundamentals(), marketCut.immediate);
  assert.ok(nudgedFund.economy > 50 && nudgedFund.services < 50);
  const mergedMods = mergeFundamentalsModifiers(undefined, marketCut.ongoing);
  assert.ok(mergedMods && mergedMods.economy > 0 && mergedMods.services < 0);
  const decayedMods = decayFundamentalsModifiers(mergedMods);
  assert.ok(decayedMods && Math.abs(decayedMods.economy) < Math.abs(mergedMods.economy),
    'Ongoing policy fundamentals modifiers must decay gradually each week');

  // Macro-condition crossing wire headlines (only fire when crossing >= 62 or <= 38)
  const crossHigh = fundamentalsCrossingNews(
    { economy: 61.2, services: 50, security: 38.5 },
    { economy: 62.4, services: 51, security: 37.8 },
    14,
    'Labour',
  );
  assert.equal(crossHigh.length, 2, 'Should emit headlines for economy crossing >= 62 and security crossing <= 38');
  assert.ok(crossHigh.some(item => item.id === 'fundamentals:economy:high:14'));
  assert.ok(crossHigh.some(item => item.id === 'fundamentals:security:low:14'));
  const stayPast = fundamentalsCrossingNews(
    { economy: 63, services: 50, security: 36 },
    { economy: 65, services: 50, security: 34 },
    15,
    'Labour',
  );
  assert.equal(stayPast.length, 0, 'Must not repeat headlines when staying beyond threshold');
  const econLowWeeks = Array.from({ length: 20 }, (_, i) => fundamentalsCrossingNews(
    { economy: 40, services: 50, security: 50 },
    { economy: 37, services: 50, security: 50 },
    i + 1,
    'Labour',
    'Keir Starmer',
  )[0]?.text ?? '');
  assert.ok(econLowWeeks.some(text => text.includes('Keir Starmer')),
    'Economy strain variations should be able to name the PM/leader');
  assert.ok(new Set(econLowWeeks).size >= 2, 'Economy strain headlines should rotate across weeks');
  assert.ok(econLowWeeks.every(text => text.length > 0 && !text.includes('{')),
    'Headline templates must resolve all placeholders');
  const servicesLowWeeks = Array.from({ length: 20 }, (_, i) => fundamentalsCrossingNews(
    { economy: 50, services: 40, security: 50 },
    { economy: 50, services: 37, security: 50 },
    i + 1,
    'Labour',
    'Keir Starmer',
  )[0]?.text ?? '');
  assert.ok(servicesLowWeeks.some(text => /strike|waiting|hospitals|Strains/i.test(text)),
    'Services strain variations should cover concrete public-service storylines');
  assert.ok(new Set(servicesLowWeeks).size >= 2, 'Services strain headlines should rotate across weeks');
  const repeatSameWeek = fundamentalsCrossingNews(
    { economy: 40, services: 50, security: 50 },
    { economy: 37, services: 50, security: 50 },
    7,
    'Labour',
    'Keir Starmer',
  )[0]?.text;
  assert.equal(repeatSameWeek, econLowWeeks[6], 'Same week must pick the same deterministic headline variant');

  // Fundamentals indicator arrows reflect active policy/priority drift even when week-over-week delta is flat
  const flatBars = fundamentalsIndicators({ economy: 50, services: 50, security: 50 }, { economy: 50, services: 50, security: 50 });
  assert.equal(flatBars[0].trend, 'flat');
  const driftBars = fundamentalsIndicators(
    { economy: 50, services: 50, security: 50 },
    { economy: 50, services: 50, security: 50 },
    { economy: 0.45, services: -0.3 },
  );
  assert.equal(driftBars[0].trend, 'up', 'Active positive policy/priority drift should show upward trend');
  assert.equal(driftBars[1].trend, 'down', 'Active negative policy/priority drift should show downward trend');
  assert.equal(driftBars[2].trend, 'flat');

  // Coalition partner tension nudges from governing event choices / policy pledges
  const leadParty = createCandidate(301, 'PM', 'Labour', -20, 0, 0, -25, 0, 10, 0);
  const libPartner = createCandidate(302, 'DPM', 'LibDems', -30, 30, -20, 15, -10, 50, 20);
  const authClash = applyPolicyCoalitionTension(
    { incumbentGovernment: ['Labour', 'LibDems'], candidates: [leadParty, libPartner], coalitionTension: { LibDems: 4 } },
    'Labour',
    { auth_ana: -18 },
  );
  assert.ok(authClash && authClash.LibDems > 5, `Authoritarian move against libertarian partner should raise tension, got ${authClash?.LibDems}`);
  const libAlign = applyPolicyCoalitionTension(
    { incumbentGovernment: ['Labour', 'LibDems'], candidates: [leadParty, libPartner], coalitionTension: { LibDems: 4 } },
    'Labour',
    { auth_ana: 18 },
  );
  assert.ok(libAlign && libAlign.LibDems < 4, `Libertarian move aligned with partner should ease tension, got ${libAlign?.LibDems}`);
  assert.equal(
    applyPolicyCoalitionTension({ incumbentGovernment: ['Labour'], candidates: [leadParty], coalitionTension: {} }, 'Labour', { auth_ana: -18 }),
    undefined,
    'Single-party government should not produce coalition tension nudges',
  );

  // Opposition issue-ownership opening when national fundamentals are strained (<= 42)
  const leftPm = createCandidate(401, 'PM', 'LeftGov', -10, 0, 0, -35, 0, 0, 0);
  const rightOpp = createCandidate(402, 'Opp', 'MarketOpp', 10, 0, 0, 25, 0, 0, 0);
  rightOpp.is_player = true;
  const moodNeutral = { prog_cons: 0, nat_glob: 0, env_eco: 0, soc_cap: 0, pac_mil: 0, auth_ana: 0, rel_sec: 0 };
  advanceIssueOwnership(
    [leftPm, rightOpp],
    ['LeftGov'],
    { economy: 36, services: 50, security: 50 },
    null,
    moodNeutral,
  );
  assert.ok((rightOpp.issueOwnership?.soc_cap ?? 0) > 0.15,
    `Contrasting opposition party should gain Economy credibility during slump, got ${rightOpp.issueOwnership?.soc_cap}`);
  assert.ok((leftPm.issueOwnership?.soc_cap ?? 0) < 0,
    'Governing PM should lose Economy credibility during slump');
}

console.log('Engine overhaul + 8.5a/8.5b verified · same-scope isolation, turnout realism, valence, traits, ground game, agenda, contrast, governing priorities, issue ownership, no-confidence, lifecycle continuity, saves');
