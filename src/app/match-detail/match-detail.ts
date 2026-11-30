import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { LeagueApi, LpChange, MatchDetail, MatchParticipant, MatchTeam, MatchTimeline, errorMessage } from '../league-api';
import { PlayerBreakdown } from '../player-breakdown/player-breakdown';
import { StaticData } from '../static-data';
import { formatLp, queueName } from '../stats';

const POSITIONS: Record<string, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bot',
  UTILITY: 'Support',
};

/** Blue and red side colors (categorical slots 1 and 8, dark mode). */
const SIDE_COLORS: Record<number, string> = { 100: '#338ced', 200: '#eb6263' };

interface TeamView {
  team: MatchTeam;
  label: string;
  result: string;
  color: string;
  players: MatchParticipant[];
}

@Component({
  selector: 'app-match-detail',
  imports: [DecimalPipe, PlayerBreakdown],
  templateUrl: './match-detail.html',
})
export class MatchDetailDialog {
  private readonly api = inject(LeagueApi);
  protected readonly data = inject(StaticData);

  readonly matchId = input.required<string>();
  /** The player whose card the match was opened from; their row is highlighted. */
  readonly focusPuuid = input<string | null>(null);
  readonly lpChange = input<LpChange | null>(null);
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly match = signal<MatchDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly formatLp = formatLp;

  /** Player whose build order and charts are shown; the timeline loads on the first click. */
  protected readonly selected = signal<string | null>(null);
  protected readonly timeline = signal<MatchTimeline | null>(null);
  protected readonly timelineError = signal<string | null>(null);
  private timelineRequested = false;

  protected readonly selectedPlayer = computed(
    () => this.match()?.participants.find((p) => p.puuid === this.selected()) ?? null,
  );

  constructor() {
    effect((onCleanup) => {
      const id = this.matchId();
      this.match.set(null);
      this.error.set(null);
      this.selected.set(null);
      this.timeline.set(null);
      this.timelineError.set(null);
      this.timelineRequested = false;
      const sub = this.api.getMatch(id).subscribe({
        next: (m) => this.match.set(m),
        error: (err) => this.error.set(errorMessage(err)),
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      const el = this.dialog().nativeElement;
      if (!el.open) el.showModal();
    });

    this.data.loadItems();
  }

  protected readonly isArena = computed(() => this.match()?.teams.some((t) => t.placement != null) ?? false);

  protected readonly teams = computed<TeamView[]>(() => {
    const m = this.match();
    if (!m) return [];
    const order = Object.keys(POSITIONS);
    return m.teams.map((team) => {
      const players = m.participants
        .filter((p) => p.teamId === team.teamId)
        .sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position));
      const arena = team.placement != null;
      return {
        team,
        players,
        color: SIDE_COLORS[team.teamId] ?? '#9887ef',
        label: arena ? `${ordinal(team.placement!)} place` : team.teamId === 100 ? 'Blue side' : 'Red side',
        result: players.every((p) => p.remake) ? 'Remake' : team.win ? 'Victory' : 'Defeat',
      };
    });
  });

  protected readonly focus = computed(() => this.match()?.participants.find((p) => p.puuid === this.focusPuuid()) ?? null);

  /** Highest damage in the game, so each damage bar is relative to the top damage dealer. */
  protected readonly maxDamage = computed(() => Math.max(1, ...(this.match()?.participants.map((p) => p.damageToChampions) ?? [1])));

  protected readonly header = computed(() => {
    const m = this.match();
    if (!m) return null;
    const date = new Date(m.gameEndTimestamp).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const patch = m.gameVersion.split('.').slice(0, 2).join('.');
    return { queue: queueName(m.queueId), duration: duration(m.gameDurationSeconds), date, patch };
  });

  protected position(p: MatchParticipant) {
    return POSITIONS[p.position] ?? '';
  }

  protected kda(p: MatchParticipant) {
    return ((p.kills + p.assists) / Math.max(1, p.deaths)).toFixed(2);
  }

  protected csPerMin(p: MatchParticipant) {
    const minutes = (this.match()?.gameDurationSeconds ?? 60) / 60;
    return (p.creepScore / minutes).toFixed(1);
  }

  protected gold(n: number) {
    return `${(n / 1000).toFixed(1)}k`;
  }

  protected multiKill(p: MatchParticipant) {
    return ({ 2: 'Double', 3: 'Triple', 4: 'Quadra', 5: 'Penta' } as Record<number, string>)[p.largestMultiKill] ?? null;
  }

  protected select(p: MatchParticipant) {
    this.selected.set(p.puuid);
    if (!this.timelineRequested) {
      this.timelineRequested = true;
      this.api.getMatchTimeline(this.matchId()).subscribe({
        next: (t) => this.timeline.set(t),
        error: (err) => {
          this.timelineError.set(errorMessage(err));
          this.timelineRequested = false; // allow a retry on the next click
        },
      });
    }
    // Bring the breakdown into view once it renders.
    setTimeout(() => document.getElementById('md-breakdown')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  protected close() {
    this.dialog().nativeElement.close();
  }

  /** Clicking the dimmed backdrop (outside the panel) closes the dialog. */
  protected onDialogClick(event: MouseEvent) {
    if (event.target === this.dialog().nativeElement) this.close();
  }
}

function duration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function ordinal(n: number) {
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return `${n}${suffix}`;
}
