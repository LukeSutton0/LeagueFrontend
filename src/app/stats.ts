import { LpChange, MatchSummary, RankedEntry } from './league-api';

export interface QueueFilter {
  id: string;
  label: string;
  queueIds: number[] | null; // null = every queue
}

export const QUEUE_FILTERS: QueueFilter[] = [
  { id: 'all', label: 'All queues', queueIds: null },
  { id: 'solo', label: 'Ranked Solo/Duo', queueIds: [420] },
  { id: 'flex', label: 'Ranked Flex', queueIds: [440] },
  { id: 'normal', label: 'Normals', queueIds: [400, 430, 480, 490] },
  { id: 'aram', label: 'ARAM', queueIds: [450, 2400] },
];

const QUEUE_NAMES: Record<number, string> = {
  0: 'Custom',
  400: 'Normal Draft',
  420: 'Ranked Solo/Duo',
  430: 'Normal Blind',
  440: 'Ranked Flex',
  450: 'ARAM',
  480: 'Swiftplay',
  490: 'Quickplay',
  700: 'Clash',
  900: 'ARURF',
  1700: 'Arena',
  1900: 'URF',
  2400: 'ARAM Mayhem',
};

export function queueName(queueId: number): string {
  return QUEUE_NAMES[queueId] ?? `Queue ${queueId}`;
}

export interface PlayerStats {
  matches: MatchSummary[]; // filtered, newest first, remakes included
  wins: number;
  losses: number;
  games: number; // excludes remakes
  winRate: number | null; // 0..1
  streak: { win: boolean; count: number } | null;
  kda: number | null;
  lpByMatch: Map<string, LpChange>;
  netLp: number | null; // sum of LP changes touching the filtered matches; null when none are known
}

export function computeStats(all: MatchSummary[], filter: QueueFilter, lpChanges: LpChange[] = []): PlayerStats {
  const matches = all
    .filter((m) => !filter.queueIds || filter.queueIds.includes(m.queueId))
    .sort((a, b) => b.gameEndTimestamp - a.gameEndTimestamp);
  const counted = matches.filter((m) => !m.remake);
  const wins = counted.filter((m) => m.win).length;
  const losses = counted.length - wins;

  let streak: PlayerStats['streak'] = null;
  if (counted.length) {
    const win = counted[0].win;
    let count = 0;
    while (count < counted.length && counted[count].win === win) count++;
    streak = { win, count };
  }

  const k = counted.reduce((s, m) => s + m.kills, 0);
  const d = counted.reduce((s, m) => s + m.deaths, 0);
  const a = counted.reduce((s, m) => s + m.assists, 0);

  const shown = new Set(matches.map((m) => m.matchId));
  const lpByMatch = new Map<string, LpChange>();
  let netLp: number | null = null;
  for (const change of lpChanges) {
    if (!change.matchIds.some((id) => shown.has(id))) continue;
    netLp = (netLp ?? 0) + change.delta;
    for (const id of change.matchIds) lpByMatch.set(id, change);
  }

  return {
    matches,
    lpByMatch,
    netLp,
    wins,
    losses,
    games: counted.length,
    winRate: counted.length ? wins / counted.length : null,
    streak,
    kda: counted.length ? (k + a) / Math.max(d, 1) : null,
  };
}

export function rankedLabel(entry: RankedEntry | undefined): string {
  if (!entry) return 'Unranked';
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(entry.tier);
  const tier = entry.tier.charAt(0) + entry.tier.slice(1).toLowerCase();
  return `${tier}${apex ? '' : ' ' + entry.rank} · ${entry.leaguePoints} LP`;
}

export function timeAgo(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : new Date(timestamp).toLocaleDateString();
}

export function championIconUrl(version: string, championName: string): string {
  // The match API and Data Dragon disagree on a few ids.
  const fixes: Record<string, string> = { FiddleSticks: 'Fiddlesticks' };
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${fixes[championName] ?? championName}.png`;
}

export function profileIconUrl(version: string, iconId: number): string {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${iconId}.png`;
}

export function formatLp(delta: number): string {
  return `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)} LP`;
}
