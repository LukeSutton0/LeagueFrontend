import { LpChange, MatchSummary, TrackedPlayer } from './league-api';
import { queueName } from './stats';

/** Matches that count toward stats: remakes are excluded everywhere. */
const counted = (matches: MatchSummary[]) => matches.filter((m) => !m.remake);
const kda = (k: number, d: number, a: number) => (k + a) / Math.max(1, d);

export const POSITION_NAMES: Record<string, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bot',
  UTILITY: 'Support',
};

// ---------- 1. Champion stats ----------

export interface ChampionStat {
  champion: string;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
}

/** Per-champion record, most played first. */
export function championStats(matches: MatchSummary[]): ChampionStat[] {
  return groupStats(counted(matches), (m) => m.championName).map(({ key, ...s }) => ({ champion: key, ...s }));
}

// ---------- 5. Role stats ----------

export interface RoleStat {
  position: string;
  label: string;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
}

/** Per-lane record, most played first. Games without a lane (ARAM, Arena…) are grouped as "No lane". */
export function roleStats(matches: MatchSummary[]): RoleStat[] {
  return groupStats(counted(matches), (m) => m.position || '').map(({ key, ...s }) => ({
    position: key,
    label: POSITION_NAMES[key] ?? 'No lane',
    ...s,
  }));
}

function groupStats(matches: MatchSummary[], keyOf: (m: MatchSummary) => string) {
  const groups = new Map<string, MatchSummary[]>();
  for (const m of matches) groups.set(keyOf(m), [...(groups.get(keyOf(m)) ?? []), m]);
  return [...groups.entries()]
    .map(([key, ms]) => {
      const wins = ms.filter((m) => m.win).length;
      return {
        key,
        games: ms.length,
        wins,
        losses: ms.length - wins,
        winRate: wins / ms.length,
        kda: kda(sum(ms, 'kills'), sum(ms, 'deaths'), sum(ms, 'assists')),
      };
    })
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);
}

const sum = (ms: MatchSummary[], key: 'kills' | 'deaths' | 'assists') => ms.reduce((s, m) => s + m[key], 0);

// ---------- 3. Today's session ----------

export interface Session {
  wins: number;
  losses: number;
  games: number;
  lp: number | null;
}

/** Games that ended since local midnight, and the LP changes attached to them. */
export function todaySession(matches: MatchSummary[], lpChanges: LpChange[], now = new Date()): Session {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const today = counted(matches).filter((m) => m.gameEndTimestamp >= midnight);
  const ids = new Set(today.map((m) => m.matchId));
  const changes = lpChanges.filter((c) => c.matchIds.some((id) => ids.has(id)));
  const wins = today.filter((m) => m.win).length;
  return {
    wins,
    losses: today.length - wins,
    games: today.length,
    lp: changes.length ? changes.reduce((s, c) => s + c.delta, 0) : null,
  };
}

// ---------- 2. Duo stats ----------

export interface PlayerMatches {
  player: TrackedPlayer;
  matches: MatchSummary[];
  lpChanges?: LpChange[];
}

export interface DuoStat {
  a: TrackedPlayer;
  b: TrackedPlayer;
  /** Same team */
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  /** Each player's win rate in their other games */
  aApart: { games: number; winRate: number | null };
  bApart: { games: number; winRate: number | null };
  /** Games on opposite teams */
  against: number;
}

/** Every pair of tracked friends who appear in the same match, most games together first. */
export function duoStats(players: PlayerMatches[]): DuoStat[] {
  const result: DuoStat[] = [];
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const bById = new Map(counted(b.matches).map((m) => [m.matchId, m]));
      const together: MatchSummary[] = [];
      let against = 0;
      for (const m of counted(a.matches)) {
        const other = bById.get(m.matchId);
        if (!other) continue;
        if (m.teamId && m.teamId === other.teamId) together.push(m);
        else against++;
      }
      if (!together.length && !against) continue;

      const togetherIds = new Set(together.map((m) => m.matchId));
      const apart = (ms: MatchSummary[]) => {
        const rest = counted(ms).filter((m) => !togetherIds.has(m.matchId));
        return { games: rest.length, winRate: rest.length ? rest.filter((m) => m.win).length / rest.length : null };
      };
      const wins = together.filter((m) => m.win).length;
      result.push({
        a: a.player,
        b: b.player,
        games: together.length,
        wins,
        losses: together.length - wins,
        winRate: together.length ? wins / together.length : 0,
        aApart: apart(a.matches),
        bApart: apart(b.matches),
        against,
      });
    }
  }
  return result.sort((x, y) => y.games - x.games || y.against - x.against);
}

// ---------- 4. Hall of fame / shame ----------

export interface RecordEntry {
  id: string;
  kind: 'fame' | 'shame';
  title: string;
  value: string;
  player: TrackedPlayer;
  /** The match to open when the record is clicked */
  matchId: string;
  detail: string;
}

interface Candidate {
  player: TrackedPlayer;
  match: MatchSummary;
}

/** Best and worst single-game performances and streaks across every tracked friend's loaded matches. */
export function records(players: PlayerMatches[]): RecordEntry[] {
  const all: Candidate[] = players.flatMap((p) => counted(p.matches).map((match) => ({ player: p.player, match })));
  if (!all.length) return [];

  const out: RecordEntry[] = [];
  const best = (id: string, kind: RecordEntry['kind'], title: string, score: (m: MatchSummary) => number, show: (m: MatchSummary) => string, lowest = false) => {
    const pick = all.reduce((x, y) => {
      const a = score(x.match);
      const b = score(y.match);
      return (lowest ? b < a : b > a) ? y : x;
    });
    out.push({ id, kind, title, value: show(pick.match), player: pick.player, matchId: pick.match.matchId, detail: describe(pick.match) });
  };
  const ratio = (m: MatchSummary) => kda(m.kills, m.deaths, m.assists);
  const csPerMin = (m: MatchSummary) => m.creepScore / Math.max(1, m.gameDurationSeconds / 60);

  best('kills', 'fame', 'Most kills', (m) => m.kills, (m) => `${m.kills} kills`);
  best('damage', 'fame', 'Most damage', (m) => m.damageToChampions, (m) => `${m.damageToChampions.toLocaleString()} damage`);
  best('kda', 'fame', 'Best KDA', ratio, (m) => `${m.kills}/${m.deaths}/${m.assists}`);
  best('cs', 'fame', 'Best CS/min', csPerMin, (m) => `${csPerMin(m).toFixed(1)} CS/min`);
  best('deaths', 'shame', 'Most deaths', (m) => m.deaths, (m) => `${m.deaths} deaths`);
  best('worst-kda', 'shame', 'Worst KDA', ratio, (m) => `${m.kills}/${m.deaths}/${m.assists}`, true);

  // Longest streaks (per player, in time order).
  for (const win of [true, false]) {
    let top: { player: TrackedPlayer; length: number; last: MatchSummary } | null = null;
    for (const p of players) {
      let run = 0;
      for (const m of counted(p.matches).sort((x, y) => x.gameEndTimestamp - y.gameEndTimestamp)) {
        run = m.win === win ? run + 1 : 0;
        if (run > 1 && (!top || run > top.length)) top = { player: p.player, length: run, last: m };
      }
    }
    if (top) {
      out.push({
        id: win ? 'win-streak' : 'loss-streak',
        kind: win ? 'fame' : 'shame',
        title: win ? 'Longest win streak' : 'Longest losing streak',
        value: `${top.length} ${win ? 'wins' : 'losses'} in a row`,
        player: top.player,
        matchId: top.last.matchId,
        detail: `Ending ${describe(top.last)}`,
      });
    }
  }

  // Biggest single-game LP swings (exact changes only).
  const lp = players.flatMap((p) =>
    (p.lpChanges ?? [])
      .filter((c) => c.exact)
      .map((c) => ({ player: p.player, change: c, match: p.matches.find((m) => m.matchId === c.matchIds[0]) }))
      .filter((x) => x.match),
  );
  const swing = (kind: RecordEntry['kind']) => {
    const sorted = lp.filter((x) => (kind === 'fame' ? x.change.delta > 0 : x.change.delta < 0));
    if (!sorted.length) return;
    const pick = sorted.reduce((x, y) => (Math.abs(y.change.delta) > Math.abs(x.change.delta) ? y : x));
    out.push({
      id: kind === 'fame' ? 'lp-gain' : 'lp-loss',
      kind,
      title: kind === 'fame' ? 'Biggest LP gain' : 'Biggest LP loss',
      value: `${pick.change.delta > 0 ? '+' : '−'}${Math.abs(pick.change.delta)} LP`,
      player: pick.player,
      matchId: pick.match!.matchId,
      detail: describe(pick.match!),
    });
  };
  swing('fame');
  swing('shame');

  return out;
}

function describe(m: MatchSummary) {
  const days = Math.floor((Date.now() - m.gameEndTimestamp) / 86_400_000);
  const when = days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return `${m.championName} · ${queueName(m.queueId)} · ${when}`;
}
