import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { LeagueApi, LpChange, PlayerSummary, TrackedPlayer, errorMessage } from './league-api';
import { MatchDetailDialog } from './match-detail/match-detail';
import { StaticData } from './static-data';
import { DuoPanel } from './duo-panel/duo-panel';
import { LpChart } from './lp-chart/lp-chart';
import { RecordsPanel } from './records-panel/records-panel';
import { PlayerCard } from './player-card/player-card';
import { PlayerStats, QUEUE_FILTERS, computeStats, formatLp, rankedLabel } from './stats';

export type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; summary: PlayerSummary };

export interface PlayerRow {
  player: TrackedPlayer;
  state: LoadState;
  stats: PlayerStats | null;
}

@Component({
  selector: 'app-root',
  imports: [PlayerCard, LpChart, MatchDetailDialog, DuoPanel, RecordsPanel, DecimalPipe],
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly api = inject(LeagueApi);

  protected readonly queueFilters = QUEUE_FILTERS;
  protected readonly matchCounts = [10, 20, 50];
  protected readonly rankedLabel = rankedLabel;
  protected readonly formatLp = formatLp;

  protected readonly players = signal<TrackedPlayer[]>([]);
  protected readonly states = signal<Record<string, LoadState>>({});
  protected readonly matchCount = signal(20);
  protected readonly filterId = signal('all');
  private readonly staticData = inject(StaticData);
  protected readonly ddragonVersion = this.staticData.version;
  /** The match open in the details window, if any. */
  protected readonly openMatch = signal<{ matchId: string; puuid: string; lp: LpChange | null } | null>(null);
  protected readonly listError = signal<string | null>(null);
  protected readonly addError = signal<string | null>(null);
  protected readonly adding = signal(false);
  protected readonly refreshKey = signal(0);

  protected readonly filter = computed(
    () => QUEUE_FILTERS.find((f) => f.id === this.filterId()) ?? QUEUE_FILTERS[0],
  );

  /** One row per player, in the order they were added (used for the cards). */
  protected readonly rows = computed<PlayerRow[]>(() =>
    this.players().map((player) => {
      const state = this.states()[player.id] ?? { status: 'loading' };
      const stats = state.status === 'ready' ? computeStats(state.summary.matches, this.filter(), state.summary.lpChanges) : null;
      return { player, state, stats };
    }),
  );

  /** Same rows ranked by win rate for the leaderboard; players with no games sink to the bottom. */
  protected readonly leaderboard = computed(() =>
    [...this.rows()].sort(
      (a, b) =>
        (b.stats?.winRate ?? -1) - (a.stats?.winRate ?? -1) ||
        (b.stats?.games ?? 0) - (a.stats?.games ?? 0),
    ),
  );

  ngOnInit() {
    this.staticData.load();

    this.api.getPlayers().subscribe({
      next: (players) => {
        this.players.set(players);
        this.refreshAll();
      },
      error: (err) => this.listError.set(errorMessage(err)),
    });
  }

  refreshAll() {
    this.refreshKey.update((k) => k + 1);
    for (const p of this.players()) this.loadSummary(p.id);
  }

  loadSummary(id: string) {
    this.setState(id, { status: 'loading' });
    this.api.getSummary(id, this.matchCount()).subscribe({
      next: (summary) => this.setState(id, { status: 'ready', summary }),
      error: (err) => this.setState(id, { status: 'error', error: errorMessage(err) }),
    });
  }

  setMatchCount(value: string) {
    this.matchCount.set(Number(value));
    this.refreshAll();
  }

  addPlayer(input: HTMLInputElement) {
    const riotId = input.value.trim();
    const hash = riotId.lastIndexOf('#');
    if (hash <= 0 || hash === riotId.length - 1) {
      this.addError.set('Enter a full Riot ID, e.g. Spookylukee#EUW');
      return;
    }
    this.addError.set(null);
    this.adding.set(true);
    this.api.trackPlayer(riotId.slice(0, hash), riotId.slice(hash + 1)).subscribe({
      next: (player) => {
        this.adding.set(false);
        input.value = '';
        this.players.update((list) => [...list, player]);
        this.loadSummary(player.id);
      },
      error: (err) => {
        this.adding.set(false);
        this.addError.set(errorMessage(err));
      },
    });
  }

  removePlayer(player: TrackedPlayer) {
    if (!confirm(`Stop tracking ${player.name}?`)) return;
    this.api.untrackPlayer(player.id).subscribe({
      next: () => this.players.update((list) => list.filter((p) => p.id !== player.id)),
      error: (err) => alert(errorMessage(err)),
    });
  }

  /** Open a match from a panel that only knows the player id. */
  showMatchFor(playerId: string, matchId: string) {
    const row = this.rows().find((r) => r.player.id === playerId);
    if (row) this.showMatch(row, matchId);
  }

  showMatch(row: PlayerRow, matchId: string) {
    this.openMatch.set({ matchId, puuid: row.player.puuid, lp: row.stats?.lpByMatch.get(matchId) ?? null });
  }

  soloEntry(row: PlayerRow) {
    return row.state.status === 'ready'
      ? row.state.summary.ranked.find((r) => r.queueType === 'RANKED_SOLO_5x5')
      : undefined;
  }

  private setState(id: string, state: LoadState) {
    this.states.update((s) => ({ ...s, [id]: state }));
  }
}
