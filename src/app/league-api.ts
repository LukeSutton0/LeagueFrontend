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

/** Calls the League-Backend API (proxied under /api by the dev server, see proxy.conf.mjs). */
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
    if (err.status === 0 || err.status === 504) return 'Backend is not reachable. Is League-Backend running?';
    return `Request failed (${err.status})`;
  }
  return 'Something went wrong';
}
