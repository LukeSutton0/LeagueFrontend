import { LpChange, MatchSummary, TrackedPlayer } from './league-api';
import { championStats, duoStats, records, roleStats, todaySession } from './insights';

const HOUR = 3_600_000;
const now = new Date(2026, 10, 30, 22, 0, 0); // 30 Nov 2026, 22:00 local
const today = (h: number) => new Date(2026, 10, 30, h).getTime();
const yesterday = (h: number) => new Date(2026, 10, 29, h).getTime();

let seq = 0;
function match(p: Partial<MatchSummary>): MatchSummary {
  return {
    matchId: `EUW1_${++seq}`,
    queueId: 420,
    gameEndTimestamp: today(12),
    gameDurationSeconds: 1800,
    win: true,
    remake: false,
    championName: 'Syndra',
    position: 'MIDDLE',
    kills: 5,
    deaths: 5,
    assists: 5,
    creepScore: 180,
    teamId: 100,
    damageToChampions: 20000,
    gold: 11000,
    visionScore: 20,
    ...p,
  };
}
const player = (name: string): TrackedPlayer => ({ id: name, name: `${name}#EUW`, puuid: name });

describe('championStats / roleStats', () => {
  it('groups by champion and lane, ignoring remakes', () => {
    const ms = [
      match({ championName: 'Syndra', win: true }),
      match({ championName: 'Syndra', win: false, kills: 1, deaths: 10, assists: 1 }),
      match({ championName: 'Ahri', position: 'MIDDLE', win: true }),
      match({ championName: 'Leona', position: 'UTILITY', win: true }),
      match({ championName: 'Syndra', remake: true }),
    ];
    const champs = championStats(ms);
    expect(champs[0]).toMatchObject({ champion: 'Syndra', games: 2, wins: 1, losses: 1, winRate: 0.5 });
    expect(champs[0].kda).toBeCloseTo((5 + 1 + 5 + 1) / 15);

    const roles = roleStats(ms);
    expect(roles.map((r) => [r.label, r.games])).toEqual([
      ['Mid', 3],
      ['Support', 1],
    ]);
  });
});

describe('todaySession', () => {
  it('counts only games since midnight and their LP', () => {
    const a = match({ gameEndTimestamp: today(20), win: true });
    const b = match({ gameEndTimestamp: today(21), win: false });
    const old = match({ gameEndTimestamp: yesterday(23), win: true });
    const lp: LpChange[] = [
      { queueType: 'RANKED_SOLO_5x5', delta: 22, games: 1, matchIds: [a.matchId], exact: true },
      { queueType: 'RANKED_SOLO_5x5', delta: -18, games: 1, matchIds: [b.matchId], exact: true },
      { queueType: 'RANKED_SOLO_5x5', delta: 20, games: 1, matchIds: [old.matchId], exact: true },
    ];
    expect(todaySession([a, b, old], lp, now)).toEqual({ wins: 1, losses: 1, games: 2, lp: 4 });
    expect(todaySession([old], [], now)).toEqual({ wins: 0, losses: 0, games: 0, lp: null });
  });
});

describe('duoStats', () => {
  it('splits games together, against and apart', () => {
    const together1 = 'EUW1_T1';
    const together2 = 'EUW1_T2';
    const vs = 'EUW1_VS';
    const a = player('a');
    const b = player('b');
    const aMatches = [
      match({ matchId: together1, teamId: 100, win: true }),
      match({ matchId: together2, teamId: 200, win: false }),
      match({ matchId: vs, teamId: 100, win: true }),
      match({ win: true }),
    ];
    const bMatches = [
      match({ matchId: together1, teamId: 100, win: true }),
      match({ matchId: together2, teamId: 200, win: false }),
      match({ matchId: vs, teamId: 200, win: false }),
      match({ win: false }),
      match({ win: false }),
    ];
    const [duo] = duoStats([
      { player: a, matches: aMatches },
      { player: b, matches: bMatches },
    ]);
    expect(duo).toMatchObject({ games: 2, wins: 1, losses: 1, winRate: 0.5, against: 1 });
    expect(duo.aApart).toEqual({ games: 2, winRate: 1 });
    expect(duo.bApart).toEqual({ games: 3, winRate: 0 });
  });

  it('skips pairs who never shared a game', () => {
    expect(duoStats([
      { player: player('a'), matches: [match({})] },
      { player: player('b'), matches: [match({})] },
    ])).toEqual([]);
  });
});

describe('records', () => {
  it('finds best and worst games, streaks and LP swings', () => {
    const a = player('a');
    const b = player('b');
    const big = match({ kills: 20, deaths: 2, assists: 4, gameEndTimestamp: today(10) });
    const feed = match({ kills: 0, deaths: 14, assists: 1, win: false, gameEndTimestamp: today(11) });
    const aMatches = [
      match({ win: true, gameEndTimestamp: today(1) }),
      match({ win: true, gameEndTimestamp: today(2) }),
      match({ win: true, gameEndTimestamp: today(3) }),
      big,
    ];
    const bMatches = [feed, match({ win: false, gameEndTimestamp: today(12) })];
    const lp: LpChange[] = [{ queueType: 'RANKED_SOLO_5x5', delta: -31, games: 1, matchIds: [feed.matchId], exact: true }];

    const byId = Object.fromEntries(
      records([
        { player: a, matches: aMatches },
        { player: b, matches: bMatches, lpChanges: lp },
      ]).map((r) => [r.id, r]),
    );
    expect(byId['kills']).toMatchObject({ player: a, matchId: big.matchId, value: '20 kills' });
    expect(byId['deaths']).toMatchObject({ player: b, matchId: feed.matchId, value: '14 deaths' });
    expect(byId['win-streak']).toMatchObject({ player: a, value: '4 wins in a row' });
    expect(byId['loss-streak']).toMatchObject({ player: b, value: '2 losses in a row' });
    expect(byId['lp-loss']).toMatchObject({ player: b, value: '−31 LP' });
    expect(byId['lp-gain']).toBeUndefined();
  });
});
