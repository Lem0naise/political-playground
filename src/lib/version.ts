export interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '6.1.0',
    date: '2026-12-26',
    changes: [
      'The United States now offers a **Presidential election** campaign type alongside the 435-seat House and 50-seat Senate modes.',
      'US presidential general elections use the Electoral College on the existing 50-state map: each state awards its 2020 House apportionment seats plus two Senate seats to its top candidate, for 535 electoral votes and 268 to win (DC and territories remain outside the 50-state map).',
      'When no candidate reaches 268 electoral votes, the top two advance to a contingent election decided by the 50 state delegations (26 to win), with a deterministic state-share tie-break.',
      'The Campaign Desk shows a live state electoral-vote map, 268-seat bar and EV standings for US presidential campaigns; results include state winners, electoral votes, the contingent-election map and Declaration Night reveal across the 50 states.',
      'Save normalization forces national vote mode, clears district/parliament artifacts and preserves state electoral-vote breakdowns for US presidential campaigns, while France two-round and all parliamentary modes keep their existing behaviour.',
    ],
  },
  {
    version: '6.0.1',
    date: '2026-12-26',
    changes: [
      'Hotfix: the United States map now renders north-up, including the Alaska and Hawaii insets; the Albers projection is converted to SVG\'s downward y-axis when the map is built.',
      'Added USA Senate First Past the Post as a third election mode alongside State proportional and National vote share: each state elects one Senator by FPTP for 50 single-member Senate seats, with 26 seats forming a majority.',
      'Parliament charts now include a Government toggle that highlights every governing party together (dimming the opposition like a party-dot selection), shows the government\'s combined seats, and lists its parties and seat totals.',
    ],
  },
  {
    version: '6.0.0',
    date: '2026-12-26',
    changes: [
      'The Netherlands joins the full election experience: 20 kieskringen on the map feed one nationwide 150-seat Tweede Kamer list, allocated by D’Hondt highest averages with 76 seats for a majority; the setup preview, campaign stage, Results Atlas, Declaration Night reveal and coalition talks all use Dutch place words and national-list seat totals.',
      'The United States joins as a multiparty House simulation: 50 states and Alaska/Hawaii insets elect 435 House seats under the 2020 Census apportionment, with each state’s delegation chosen at large by Sainte-Laguë; the roster expands to eight parties with calibrated blocs and a plausible multiparty coalition landscape.',
      'Election modes now support optional per-country labels and descriptions, national-list PR, and per-group D’Hondt or Sainte-Laguë allocation without country-specific branching in the models.',
      'Fixed election logic across the board: presidential saves no longer decay into caretaker snap elections on load, merged local slates keep their combined opening vote, normalized player candidates stay in sync with the roster, post-poll mergers/splits/dissolutions remap district votes and seats, new parties no longer show their full vote share as swing, PR local-vote leaders are no longer mixed up with seat winners, zero-vote FPTP districts award no seat, and every poll/seat tie-break is deterministic.',
      'Results and coalitions now share the paper-and-ink light/dark design: the national-vote results briefing, coalition formation, policy and merger dialogs, and campaign graphs all follow the site theme, while Cabinet, Parliament, Sankey and ideology views stay on readable ink plates.',
      'Usability and accessibility cleanup: mobile Atlas footers keep Share and Start a new campaign available, large legends start collapsed, Places and detail cards use the right unit words and dialog semantics, the Local tab is no longer double-nested, setup confirms discarding edits, the country list is alphabetical and stable, stale legacy screens were removed, and the L map shortcut only fires when the map has focus.',
      'Added deterministic verifiers for the Netherlands D’Hondt list, the USA 435-seat Sainte-Laguë delegations, and the core electoral/save/continuity logic; frontend CI now runs them before builds.',
    ],
  },
  {
    version: '5.11.0',
    date: '2026-12-25',
    changes: [
      'Presidential election results now open with Declaration Night on the regional map: France’s 24 regions declare from widest vote lead to closest in about three seconds, with a live declared-regions counter and Skip control on the map card.',
      'The presidential reveal follows the default round, keeps First round and Second round tabs settled, and offers Replay declaration for whichever round is on screen; clicking or selecting an undeclared region reveals just that region and its result panel.',
      'Undeclared presidential regions say “Awaiting declaration” instead of spoiling the result, the region panel waits behind a quiet placeholder, reduced-motion players land on the finished map, and phones/tablets show the map above the results table so the reveal is visible on arrival.',
    ],
  },
  {
    version: '5.10.0',
    date: '2026-12-25',
    changes: [
      'Election results now open as Declaration Night: the map starts on undeclared paper, safe seats declare first in an accelerating avalanche and the closest races land last, with the UK seat map taking about 7 seconds and the seat bar counting up live.',
      'A header counter and Skip button follow the declaration; Escape skips after closing open layers, and switching tabs, detail levels or highlights settles the map cleanly.',
      'Click, search or arrow-select an undeclared seat to reveal just that seat and open its card; its tooltip says “Awaiting declaration” instead of spoiling the result.',
      'Worth a look stays behind a quiet placeholder until the map settles, and Replay declaration sits in the Map tab only.',
      'District proportional chambers declare by region wave rather than pretending planning areas are separate counts, reduced-motion players land on the final map, and returning from coalition talks or remounting after settlement skips the replay.',
    ],
  },
  {
    version: '5.9.1',
    date: '2026-12-25',
    changes: [
      'Simplified the Campaign Desk: removed the edition header and story count, news category labels, stage titles and Current poll pills, left-hand wire spines and masthead diamond markers.',
      'Retuned the Polls tab to compact single-row standings so party, bar and vote figures line up like the original poll list.',
    ],
  },
  {
    version: '5.9.0',
    date: '2026-12-25',
    changes: [
      'France can now be played as a standalone Presidential election campaign type: party leaders stand as candidates in a two-round national vote.',
      'A candidate over 50% wins the presidency in round one; otherwise the top two advance and the runoff is simulated from the actual electorate’s preferences.',
      'The campaign desk has a dedicated presidential stage with first-round vote shares, the 50% threshold and the live runoff pairing; the result screen shows both rounds and a regional results map.',
      'Presidential campaigns are saved with the campaign and older saves default to the existing parliamentary campaign types.',
    ],
  },
  {
    version: '5.8.0',
    date: '2026-12-25',
    changes: [
      'Campaign weeks now use the Campaign Desk: a Lead Story plus wire-style news list, a live projected seat and map stage, compact Polls, Blocs, Party and Local tabs, a status strip, a sticky date/progress/Continue bar and a fixed mobile action bar.',
      'Weekly decisions appear as a paper-native Decision Card at the top of the news rail, and polling stories link to the map’s party-share view.',
      'Tactical squeeze is now a background model detail: direct squeeze and pre-squeeze figures moved into a collapsed Advanced stats section in constituency details, and setup copy no longer advertises it.',
      'France now has 577 Assemblée nationale constituencies for First Past the Post, built from data.gouv.fr boundaries and calibrated to the 2024 legislative election, including overseas and French-abroad seats.',
    ],
  },
  {
    version: '5.7.1',
    date: '2026-12-25',
    changes: [
      'The Results Atlas is now the single district results screen: turnout, votes cast, policy text, final standings with votes and poll swing, voter-bloc electorates, biggest changes and regional seat allocation from the old Briefing sheet are all inside Atlas.',
      'Click a party in the map legend or final standings to highlight the seats it won on the map; click again or press Clear to reset.',
      'Final standings show each party’s seat swing from the last election and mark new parties; seat totals are saved when a new term begins.',
      'The Parliament graph defaults to the existing sitting chamber, with a toggle for the parliament if an election were held today.',
      'Every Singapore planning area now has a distinct local voter-bloc profile, so results no longer repeat identically across a region.',
      'Constituency results label the pre-squeeze figure clearly and only show it when tactical squeeze changed that party’s share.',
    ],
  },
  {
    version: '5.7.0',
    date: '2026-12-16',
    changes: [
      'Belgium, Israel, Singapore and the United Kingdom can choose district elections at setup; the UK uses First Past the Post across 650 constituencies calibrated to the 2024 general election.',
      'UK parties can be scoped to Great Britain, Scotland, Wales or Northern Ireland, so regional parties contest only their own districts.',
      'District votes are projected from local voter-bloc composition and current bloc-level vote intentions, giving stable local results as national polling moves.',
      'District maps and local voter-bloc profiles give each area its own political geography.',
      'First Past the Post districts use tactical squeeze to move third-party support to the top two.',
      'District results show a clickable seat map with a full vote breakdown for every district, plus seat totals and regional allocations.',
      'Coalition talks in district modes bargain over seats rather than vote share.',
      'Graphs include a dot chamber showing each seat as a person, and the results screen uses the same circular parliament dot chart.',
      'A new website-like shell and light/dark theme unify setup, campaign and results styling.',
      'District elections open in an Ostrakon-inspired Results Atlas with a map-first layout, coloured seat bar, party-share and lead views, constituency/region/nation detail levels, search and highlights; the original results sheet is available as Briefing.',
    ],
  },
  {
    version: '5.6.0',
    date: '2026-12-11',
    changes: [
      'Unaffiliated voters use the regular four-week analyst report, based on the average views of all their members.',
      'The homepage shows elections played in the last seven days, and election results link to Discord.',
    ],
  },
  {
    version: '5.5.0',
    date: '2026-12-11',
    changes: [
      'The news feed highlights sustained polling gains and losses, shows the figures, and names the actual head of government.',
      'AI parties check whether a whole coalition can agree on policy and cabinet posts before opening majority talks.',
      'Bloc profiles adjust gradually to lasting changes while voters can still move between blocs or become unaffiliated.',
      'The bloc panel shows turnout and support among unaffiliated voters. Its analyst report compares your platform with supporters and nearby non-supporters.',
      'New parties form less often. They need a lasting gap in representation and take more varied positions on secondary issues.',
      'Voters remember parties through short spells of abstention.',
      'Snap elections give parties four weeks to campaign, and walkouts show the caretaker transition before the next poll.',
      'A governing leader who survives a public leadership challenge costs the government a little approval.',
    ],
  },
  {
    version: '5.4.0',
    date: '2026-12-06',
    changes: [
      'Generated parties reroll names that repeat an existing party’s distinctive words.',
      'The campaign header shows today’s campaign date and the election countdown.',
      'Coalition disagreements can damage approval, force a partner out, or bring down the government.',
      'Discretionary snap elections require time in office and a cooldown that carries across terms.',
      'New parties focus on two defining issues and face a fading launch penalty in polling and turnout.',
      'New parties form around sustained gaps in voter representation. Bloc reactions and party factions use current voter views.',
      'Voter opinion shifts carry over between polls, and bloc analysis uses current member values.',
      'New AI party leaders can announce a policy aimed at their strongest voter bloc.',
    ],
  },
  {
    version: '5.3.0',
    date: '2026-12-05',
    changes: [
      'Polling graphs work in browsers without Array.findLast, and snap elections preserve an open mayoral nomination window.',
      'AI heads of government can rarely announce a planned retirement after two full terms in office.',
      'Campaign mergers let players keep their party name, enter a new one, or choose a suggested name.',
      'Returning heads of government keep their jobs at the start of a new term and face future leadership pressure based on the new election result.',
      'Added 56 policy commitments. Each topic offers four weekly choices, two in each ideological direction.',
      'Party exits, splits and mergers report actual polling context, and new-party coverage formats turnout thresholds as percentages.',
      'Generated party leaders draw a complete name from weighted naming pools specific to each setting.',
      'Weekly polling bars use a labelled vote-share scale that holds steady through short dips.',
      'New parties take names from their policies, factions and local roots. Campaign news uses a wider range of cities across all settings.',
      'Polling and leadership history have separate shortcuts. Election dividers sit inside the timeline of a leader who stays in office.',
      'Potential coalition partners are sorted by a mix of voting strength and policy compatibility by default.',
      'Heads of government can call snap elections, and AI incumbents sometimes seek a fresh mandate when polls favour them.',
      'Negotiate mergers with compatible parties and respond to rare faction disputes that can lead to breakaways or full splits.',
      'Campaign dates use the same year, month, and week format across the game. The campaign header counts down the weeks to the election.',
      'Cabinet talks use the majority target for bargaining, and government history groups leaders across party-name changes and shows campaign dates.',
      'Reduced automatic opposition pressure, slowed polling recovery after leaving office, and marked changes in coalition composition on the government graph.',
      'Belgium now runs occasional mayoral races, with optional campaign decisions and a city-by-city register of mayors.',
    ],
  },
  {
    version: '5.2.0',
    date: '2026-12-03',
    changes: [
      'Party and government polling graphs show campaign dates, and the history tab uses the local office title.',
      'Widened the desktop campaign and tightened weekly polling rows while keeping the taller bars and a visible zero swing.',
      'Post-election leadership news distinguishes losing votes from leaving government.',
      'Weekly polling uses thicker bars with visible vote shares. The main election action sits below the chart and turnout.',
      'Unified the campaign footer and simplified election results, with the incoming cabinet above final standings.',
      'Refined campaign setup and weekly polling, added the campaign calendar and ideology map to their new locations, and consolidated election results and government history.',
      'Reworked the developing stories deck with 15 new arcs, clearer political choices, and role-specific responses.',
      'Policy announcements and event choices each shift ideology over four polls, with the strongest effect first. Overlapping shifts add together.',
    ],
  },
  {
    version: '5.1.0',
    date: '2026-12-02',
    changes: [
      'Analytics distinguishes file exports, imports, and browser resumes, and tracks campaign and election milestones.',
      'The largest party gets a second chance to form a minority coalition if majority talks fail.',
      'Players can offer any unassigned cabinet posts. Parties can refuse over policy, and AI negotiators consider a wider range of partners.',
      'Giving coalition partners more than half the cabinet lowers starting government approval. Offers preview the cost.',
      'Parties make a cabinet counteroffer whenever available posts can bridge their differences.',
      'Country and party pickers show more rows, and save imports sit with saved campaigns.',
      'Coalition talks show how many percentage points are needed to reach 50.1%.',
      'Sitting leaders stay in office through a confidence-triggered election. Returning governments carry more of their approval into the next term.',
      'Polling graph milestones name the parties that formed or continued governing.',
      'Government history ranks heads of government by time in office and preserves historical party colours and coalition ideology.',
      'Added government and leadership history, and marked elections and government changes on multi-term graphs.',
      'Cabinet offers open in a dialog, completed coalitions show their ideology, and Continue Playing appears at the top of results.',
      'Policy announcements now have a 12-week cooldown. Select policies, parties, rosters, and cabinet positions directly on their tiles.',
      'Event choices and policy announcements spread their ideology shifts over four polls.',
      'Announce a policy to commit to a new position on any issue. It goes public the following week and shifts your ideology over time.',
      'Added deletion for older browser saves and limited new campaign selection to locations with voter blocs.',
    ],
  },
  {
    version: '5.0.0',
    date: '2026-12-02',
    changes: [
      'Autosave records an event decision and the resulting poll together, and reuses the electorate stored in the browser.',
      'Opening coalition talks use the parties that contested the poll. Election results reflect who actually joins the government.',
      'Party IDs stay unique across splits, dissolutions, and mergers, preserving the parties shown in voter transfer reports.',
      'Post-election coverage uses distinct headlines.',
      'The electoral effects of government approval stay with parties and fade gradually after they leave office.',
      'Polling graphs show all parties by default and can include up to five previous terms.',
      'Assigned distinct newspaper mastheads to post-election headlines when enough outlets are available.',
      'Moved the campaign save and export controls below the party ideology map, with a Discord link alongside them.',
    ],
  },
  {
    version: '4.13.0',
    date: '2026-12-01',
    changes: [
      'Added 28 developing stories and 59 standalone events, including fictional scenarios inspired by public inquiries and disputes.',
      'New stories can respond to a decisive coalition partner, a real turnout drop, or a recent party split. Decisions have role-specific wording and their own follow-up coverage.',
    ],
  },
  {
    version: '4.12.1',
    date: '2026-12-01',
    changes: [
      'Coalition partners bargain for cabinet influence that reflects their vote share. An unassigned deputy post goes to the largest substantial junior partner.',
      'Party split headlines match the leaders of the successor and rebel wings.',
    ],
  },
  {
    version: '4.12.0',
    date: '2026-12-01',
    changes: ['Polling graphs can compare government approval and vote share, track voter blocs, and filter parties and weeks.'],
  },
  {
    version: '4.11.0',
    date: '2026-12-01',
    changes: [
      'Governments can lose confidence and trigger a caretaker election. Parties in office are protected from dissolution.',
      'Approval has a gentler effect on vote switching. Some supporters of deeply unpopular governments stay home.',
      'Voter blocs can gain and lose members as voters’ views change. Polling shows electorate share separately from turnout.',
    ],
  },
  {
    version: '4.10.0',
    date: '2026-12-01',
    changes: [
      'Hung opening polls go straight to coalition negotiations.',
      'Coalitions negotiate complete cabinet packages with counteroffers and more selective invitations.',
      'Coalition talks have a news feed, a live ideology profile, and a pause before the mandate passes to another party.',
    ],
  },
  {
    version: '4.9.0',
    date: '2026-12-01',
    changes: [
      'Campaigns autosave on this device and can be resumed from the main menu.',
      'Saved campaigns retain pending decisions, coalition offers, and early election dates. Save files can still be imported and exported.',
    ],
  },
  {
    version: '4.8.3',
    date: '2026-12-01',
    changes: [
      'The option to form a coalition appears above the final election statistics.',
      'Country search recognises alternate names, abbreviations, and local spellings.',
    ],
  },
  {
    version: '4.8.2',
    date: '2026-12-01',
    changes: [
      'Falling below 30% or 20% approval draws headlines about pressure on the government.',
      'A sitting head of government facing a leadership challenge can call a snap election for two weeks later.',
    ],
  },
  {
    version: '4.8.1',
    date: '2026-12-01',
    changes: [
      'Government approval has more influence on voting, with a steeper penalty below 40% approval.',
      'The campaign sidebar shows public approval alongside the governing parties’ combined vote share.',
    ],
  },
  {
    version: '4.8.0',
    date: '2026-12-01',
    changes: [
      'New parties take up a few of their founding bloc’s priorities and build a broader platform around them.',
      'Party splits and breakaways happen less often. The recognised successor of a split governing party takes its place in government.',
      'Government approval affects how people vote for parties in office. Leadership resignations and fractures among governing parties damage approval.',
      'A sitting head of government’s resignation can bring the next election forward. Saves preserve the early date for the current term.',
    ],
  },
  {
    version: '4.7.0',
    date: '2026-12-01',
    changes: [
      'Pick a country and choose which party to lead. The country roster is ready to play where a preset is available.',
      'Mix rosters from different countries, create your own party, or review suggested mergers from the party screen.',
      'Coalition stories name a sitting junior partner, fallback polling headlines use the actual rankings, and story follow-ups report the aftermath.',
      'Review your choice before starting the campaign. Going back to the country picker keeps your setup draft.',
    ],
  },
  {
    version: '4.6.0',
    date: '2026-11-06',
    changes: [
      'Simplified the news feed by removing story progress labels, decision tags and polling captions.',
      'Government references in events can name the lead party, and campaign coverage no longer announces the election countdown as a news detail.',
      'Standalone decisions run on their own schedule alongside developing stories.',
      'Quiet weeks can feature a headline and short caption from the event deck.',
      'All 299 standalone events are tagged by subject. Campaign Focus and public mood trends use those tags to surface relevant decisions.',
      'Trends make the news when they start or conclude. The campaign no longer publishes weekly trend trackers or predicts how long a new trend will last.',
      'Event copy gives preference to local cities, regions and newspapers and uses their names more naturally.',
    ],
  },
  {
    version: '4.5.0',
    date: '2026-11-06',
    changes: [
      "Party splits are now about an issue: the two halves divide on one named axis (the leader's recent move, a split in the party's own voters, or its defining position), and the headline says what the fight is over.",
      "Splinter and breakaway names are composed from a per-country vocabulary (54 lexicons), so splits produce names like 'Moravian Civic Alliance', 'Union for Berlin' or 'Mumbai Secular Alliance' instead of 'New Real Alliance'.",
      "Fixed duplicate splinter names: a full split no longer produces the same name twice with a '(2)' suffix.",
      "Breakaway factions take the wing that opposed the leader's course, and both halves keep distinct ideologies rather than random noise on every axis.",
      "New parties now actually form: the old trigger (bloc turnout under 40%) almost never fired, so the feature was dead. Blocs can also spawn a movement when the leading party is weak, new parties reflect their bloc's values, get distinct colours, and are named from the country lexicon.",
      "Fixed party mergers, which never fired: ideology similarity compared fields live candidates do not have. Merged parties now get a generated name (or keep the larger party's name) instead of always inheriting the first party's name.",
      "Party-life-cycle headlines move to the shared template pools, gain the issue they are about, and no longer adapt the player's role.",
    ],
  },
  {
    version: '4.4.0',
    date: '2026-11-05',
    changes: [
      "Decisions now move the vote. Standing (the party's popularity offset) is calibrated so a strong answer is worth roughly +1.5% and a bad one about the same, and it fades over a quarter instead of vanishing before polls are counted.",
      "Scandals and momentum now bite: party-trend effects, incumbency fatigue, bandwagon and per-poll variation all use the same standing scale.",
      "The public mood compounds: trends remember their direction, agree with themselves more often than they contradict, and hit 20% harder, so a campaign produces a real one-way shift instead of oscillating back.",
      "Parties adapt: how far a party sits from the public mood now drives how quickly it shifts its platform, so campaigns produce genuinely different ideological positions and more than one viable government.",
      "The campaign screen shows your standing and the biggest shift in public mood since launch, and the ideology map plots the public mood against the parties.",
      "Removed the role narration from event cards (role strips, ENACT/DEMAND/PLEDGE tags and second-person explanations). Decisions are presented as news.",
    ],
  },
  {
    version: '4.3.0',
    date: '2026-11-04',
    changes: [
      "Developing stories: 16 named news arcs (Border Crisis, Betting Scandal, Energy Squeeze, Hospital Winter, Corruption Probe, …) run for six to eight weeks across different papers, escalate through beats, and end with the decision that resolves them.",
      "Every event now belongs to a story: the modal shows the story so far and the outlet that ran it, and the aftermath coverage quotes the decision you made.",
      "Headlines carry their basis: polling headlines show national and bloc figures, platform shifts show the axis movement, and outcome cards state what was decided.",
      "Governing vs opposition: role-gated story pools, a government approval dial, and role consequences on the polls.",
      "News feed rebuilt: a developing-stories rail, stable mastheads, no repeats within a week, and fewer, sharper headlines. Removed the vague trend, economic-anxiety and polarisation filler.",
      "Events now fire from story climaxes (roughly one every three to four weeks) instead of a random deck roll every few weeks.",
      "Save format 3.0 with migration for older saves.",
    ],
  },
  {
    version: '4.2.0',
    date: '2026-11-03',
    changes: [
      "Coalition negotiations now trap focus, restore focus on close, and clear pending timers when unmounted.",
      "Reduced-motion preference disables decorative UI motion and Chart.js animations.",
      "Country data now supplies the head-of-government title (President, Chancellor, Premier, etc.) for news, cabinet and campaign labels.",
      "Removed dead bloc data and unused constants/state fields; added a data validator to CI.",
    ],
  },
  {
    version: '4.1.0',
    date: '2026-11-03',
    changes: [
      "Optional, privacy-preserving player analytics via a Cloudflare Worker + D1, disabled unless VITE_ANALYTICS_URL is configured.",
      "Aggregate admin dashboard behind Cloudflare Access, plus an in-game anonymous-analytics opt-out.",
      "Added worker typecheck/deploy docs and wired the Pages build to a VITE_ANALYTICS_URL repository variable.",
    ],
  },
  {
    version: '4.0.1',
    date: '2026-11-03',
    changes: [
      "Fixed jumping vote totals, duplicate party names, double-applied event effects and engine memory leaking between games.",
      "Party colours are now visible on the dark background; corrected country scales, event-variable keys and duplicate data.",
      "Save format 2.0 with migration for older string-news saves; new terms keep government news and event text.",
      "Added a working typecheck to CI and polished menu loading/errors, the news feed and coalition screens.",
    ],
  },
  {
    version: '4.0.0',
    date: '2026-05-11',
    changes: [
      "Major simulation overhaul: loyalty by candidate ID, scaled dynamics, party splits, mid-campaign mergers.",
      "Axis targeting system: focus campaign events on specific ideological axes.",
      "Dissolved/split/merged parties now correctly track in incumbent government.",
      "Polling graph persists dissolved party history.",
      "Base utility modifier scaled to ±500. Fixed ideology profiler centrist default.",
    ],
  },
  {
    version: '3.17.1',
    date: '2026-03-07',
    changes: [
      "Allow parties to dissolve.",
      "Allow parties to merge.",
    ],
  },
];

export const VERSION = CHANGELOG[0].version;
