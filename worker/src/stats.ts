const DAY = 86400;
const ACTIVE = "event IN ('campaign_start', 'campaign_resume', 'campaign_played', 'election_result', 'term_start')";

type Counts = Record<string, number | null>;
type ChartRow = { day: string; activePlayers: number; starts: number };
type RankingRow = { country: string; party: string; customParty: number; starts: number };

export async function getStats(db: D1Database, days: number, country?: string) {
  const now = Math.floor(Date.now() / 1000);
  const today = Math.floor(now / DAY) * DAY;
  const since = today - Math.max(0, days - 1) * DAY;
  const results = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS events, COUNT(DISTINCT CASE WHEN ${ACTIVE} THEN visitor_id END) AS activePlayers,
      SUM(event='campaign_start') AS starts, SUM(event='campaign_resume') AS resumes,
      SUM(event='election_result') AS elections, SUM(event='election_result' AND election_type='snap') AS snapElections,
      SUM(event='term_start') AS terms, SUM(event IN ('save','save_export')) AS exports,
      SUM(event='save_import') AS imports, SUM(event='save_load') AS legacyLoads,
      SUM(event='campaign_start' AND custom_party=1) AS customStarts,
      SUM(event='discord_click_home') AS discordHome,
      SUM(event='discord_click_results') AS discordResults,
      SUM(event='discord_click_footer') AS discordFooter
      FROM events WHERE received_at >= ?`).bind(since).first<Counts>(),
    db.prepare(`SELECT date(received_at,'unixepoch') AS day,
      COUNT(DISTINCT CASE WHEN ${ACTIVE} THEN visitor_id END) AS activePlayers,
      SUM(event='campaign_start') AS starts FROM events WHERE received_at >= ? GROUP BY day`)
      .bind(since).all<ChartRow>(),
    db.prepare(`SELECT date(first_at,'unixepoch') AS day, COUNT(*) AS visitors FROM
      (SELECT MIN(received_at) AS first_at FROM events GROUP BY visitor_id HAVING MIN(received_at) >= ?)
      GROUP BY day`).bind(since).all<{day: string; visitors: number}>(),
    db.prepare(`SELECT country, COUNT(*) AS starts FROM events WHERE received_at >= ? AND event='campaign_start'
      AND country IS NOT NULL GROUP BY country ORDER BY starts DESC, country`).bind(since).all<{country: string; starts: number}>(),
    db.prepare(`SELECT country, party, custom_party AS customParty, COUNT(*) AS starts FROM events WHERE received_at >= ?
      AND event='campaign_start' AND party IS NOT NULL
      AND (? IS NULL OR country=?) GROUP BY country, party, custom_party ORDER BY starts DESC, party, country LIMIT 20`)
      .bind(since, country ?? null, country ?? null).all<RankingRow>(),
    db.prepare(`SELECT COALESCE(version,'Unknown') AS version, COUNT(DISTINCT visitor_id) AS players
      FROM events WHERE received_at >= ? AND ${ACTIVE} GROUP BY version ORDER BY players DESC LIMIT 10`)
      .bind(since).all<{version: string; players: number}>(),
    db.prepare(`SELECT MAX(received_at) AS lastReceived,
      SUM(received_at >= ?) AS today, SUM(received_at >= ? AND received_at < ?) AS yesterday
      FROM events WHERE received_at >= ? OR id=(SELECT id FROM events ORDER BY received_at DESC LIMIT 1)`)
      .bind(today, today - DAY, today, today - DAY).first<Counts>(),
    db.prepare(`SELECT COUNT(*) AS eligible, SUM(EXISTS(
      SELECT 1 FROM events AS started WHERE started.event='campaign_start' AND started.setup_id=opened.setup_id
        AND started.visitor_id=opened.visitor_id AND started.received_at BETWEEN opened.received_at AND opened.received_at+?
      )) AS converted FROM events AS opened
      WHERE opened.event='campaign_launch' AND opened.setup_id IS NOT NULL AND opened.received_at BETWEEN ? AND ?`)
      .bind(DAY, since, now - DAY).first<Counts>(),
    db.prepare(`SELECT COUNT(*) AS eligible, SUM(EXISTS(
      SELECT 1 FROM events AS finished WHERE finished.event='election_result' AND finished.campaign_id=started.campaign_id
        AND finished.term=1 AND finished.visitor_id=started.visitor_id
        AND finished.received_at BETWEEN started.received_at AND started.received_at+?
      )) AS converted FROM events AS started
      WHERE started.event='campaign_start' AND started.campaign_id IS NOT NULL AND started.received_at BETWEEN ? AND ?`)
      .bind(7 * DAY, since, now - 7 * DAY).first<Counts>(),
    db.prepare(`SELECT COUNT(*) AS eligible, SUM(EXISTS(
      SELECT 1 FROM events AS next WHERE next.event='term_start' AND next.campaign_id=finished.campaign_id
        AND next.term=finished.term+1 AND next.visitor_id=finished.visitor_id
        AND next.received_at BETWEEN finished.received_at AND finished.received_at+?
      )) AS converted FROM events AS finished
      WHERE finished.event='election_result' AND finished.campaign_id IS NOT NULL AND finished.term IS NOT NULL
        AND finished.received_at BETWEEN ? AND ?`).bind(DAY, since, now - DAY).first<Counts>(),
  ] as const);
  const [summary, daily, firstSeen, countries, parties, versions, delivery, setup, completion, continuation] = results;
  const dayKey = (date: number) => new Date(date * 1000).toISOString().slice(0, 10);
  const dateKeys = Array.from({ length: days || 1 }, (_, i) => dayKey(since + i * DAY));
  const dailyByDate = new Map(daily.results.map(row => [row.day, row]));
  const firstSeenByDate = new Map(firstSeen.results.map(row => [row.day, row.visitors]));
  return {
    days, since: new Date(since * 1000).toISOString(), generatedAt: new Date(now * 1000).toISOString(),
    summary, daily: dateKeys.map(day => dailyByDate.get(day) ?? { day, activePlayers: 0, starts: 0 }),
    newPlayersByDay: dateKeys.map(day => ({ day, visitors: firstSeenByDate.get(day) ?? 0 })),
    countries: countries.results, parties: parties.results, versions: versions.results, delivery,
    funnel: { setup, completion, continuation },
  };
}

export async function pruneOldEvents(db: D1Database, retentionDays = 365): Promise<number> {
  const cutoff = Math.floor(Date.now() / 1000) - retentionDays * DAY;
  const result = await db.prepare('DELETE FROM events WHERE received_at < ?').bind(cutoff).run();
  return result.meta.changes ?? 0;
}
