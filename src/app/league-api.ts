import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export interface TrackedPlayer {
  id: string;
  name: string;
  puuid: string;
}

export interface MatchSummary {
  matchId: string;
  queueId: number;
  gameEndTimestamp: number;
  gameDurationSeconds: number;
  win: boolean;
  remake: boolean;
  championName: string;
  position: string;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  /** 100 = blue, 200 = red (Arena: duo id). Same value for two friends = same team. */
  teamId: number;
  damageToChampions: number;
  gold: number;
  visionScore: number;
}

export interface RankedEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  hotStreak: boolean;
}

export interface PlayerSummary {
  player: TrackedPlayer;
  profileIconId: number | null;
  summonerLevel: number | null;
  ranked: RankedEntry[];
  matches: MatchSummary[];
  failedMatches: number;
  lpChanges: LpChange[];
}

/** LP gained/lost between two ranked snapshots; exact when it covers a single match. */
export interface LpChange {
  queueType: string;
  delta: number;
  games: number;
  matchIds: string[];
  exact: boolean;
}

/** Full match details for the match window (GET /Dashboard/Matches/{id}). */
export interface MatchDetail {
  matchId: string;
  queueId: number;
  gameEndTimestamp: number;
  gameDurationSeconds: number;
  gameVersion: string;
  teams: MatchTeam[];
  participants: MatchParticipant[];
}

/** Normal games have teams 100 (blue) and 200 (red); Arena has one per duo with a placement. */
export interface MatchTeam {
  teamId: number;
  win: boolean;
  placement: number | null;
  kills: number;
  gold: number;
  barons: number;
  dragons: number;
  heralds: number;
  voidGrubs: number;
  towers: number;
  inhibitors: number;
}

export interface MatchParticipant {
  puuid: string;
  riotId: string;
  teamId: number;
  championName: string;
  champLevel: number;
  position: string;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  gold: number;
  damageToChampions: number;
  damageTaken: number;
  visionScore: number;
  controlWards: number;
  items: number[];
  trinket: number;
  spell1: number;
  spell2: number;
  keystone: number;
  secondaryStyle: number;
  win: boolean;
  remake: boolean;
  placement: number | null;
  largestMultiKill: number;
  trackedPlayerId: string | null;
}

/** Per-player progression through a match (GET /Dashboard/Matches/{id}/Timeline). */
export interface MatchTimeline {
  matchId: string;
  players: TimelinePlayer[];
}

export interface TimelinePlayer {
  puuid: string;
  participantId: number;
  frames: TimelineFrame[];
  items: ItemEvent[];
  /** Skill slot per level-up: 1 = Q, 2 = W, 3 = E, 4 = R */
  skillOrder: number[];
  kills: number[];
  deaths: number[];
}

export interface TimelineFrame {
  timestamp: number;
  totalGold: number;
  xp: number;
  level: number;
  cs: number;
  damageToChampions: number;
}

export interface ItemEvent {
  timestamp: number;
  itemId: number;
  type: 'PURCHASED' | 'SOLD';
}

/** One ranked snapshot; absoluteLp puts every tier on one scale (Iron IV 0 LP = 0, +100 per division). */
export interface LpPoint {
  timestamp: number;
  absoluteLp: number;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
}

export interface LpHistory {
  playerId: string;
  name: string;
  points: LpPoint[];
}

/** Calls the LeagueBackend API (proxied under /api by the dev server, see proxy.conf.mjs). */
@Injectable({ providedIn: 'root' })
export class LeagueApi {
  private readonly http = inject(HttpClient);

  getPlayers() {
    return this.http.get<TrackedPlayer[]>('/api/Dashboard/Players');
  }

  trackPlayer(gameName: string, tagLine: string) {
    return this.http.post<TrackedPlayer>('/api/Dashboard/Players', null, {
      params: { gameName, tagLine },
    });
  }

  untrackPlayer(id: string) {
    return this.http.delete<void>(`/api/Dashboard/Players/${id}`);
  }

  getMatch(matchId: string) {
    return this.http.get<MatchDetail>(`/api/Dashboard/Matches/${encodeURIComponent(matchId)}`);
  }

  getMatchTimeline(matchId: string) {
    return this.http.get<MatchTimeline>(`/api/Dashboard/Matches/${encodeURIComponent(matchId)}/Timeline`);
  }

  getLpHistory(queueType: string, days: number) {
    return this.http.get<LpHistory[]>('/api/Dashboard/LpHistory', { params: { queueType, days } });
  }

  getSummary(id: string, count: number) {
    return this.http.get<PlayerSummary>(`/api/Dashboard/Players/${id}/Summary`, {
      params: { count },
    });
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (Array.isArray(err.error) && err.error.length) return err.error.join('; ');
    if (err.status === 0 || err.status === 504) return 'Backend is not reachable. Is LeagueBackend running?';
    return `Request failed (${err.status})`;
  }
  return 'Something went wrong';
}
