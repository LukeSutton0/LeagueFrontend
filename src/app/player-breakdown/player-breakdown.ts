import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ItemEvent, MatchParticipant, MatchTimeline, TimelineFrame } from '../league-api';
import { StaticData } from '../static-data';
import { ChartSeries, TimelineChart } from '../timeline-chart/timeline-chart';

type Metric = 'gold' | 'cs' | 'xp' | 'damage';

const METRICS: { id: Metric; label: string; value: (f: TimelineFrame) => number }[] = [
  { id: 'gold', label: 'Gold', value: (f) => f.totalGold },
  { id: 'cs', label: 'CS', value: (f) => f.cs },
  { id: 'xp', label: 'XP', value: (f) => f.xp },
  { id: 'damage', label: 'Damage', value: (f) => f.damageToChampions },
];

/** Categorical slots 1 and 2 (dark mode): the selected player and whoever they're compared with. */
const PLAYER_COLOR = '#338ced';
const COMPARE_COLOR = '#e76624';

/** Purchases this close together count as one trip to the shop. */
const SHOP_VISIT_GAP_MS = 30_000;

@Component({
  selector: 'app-player-breakdown',
  imports: [TimelineChart],
  templateUrl: './player-breakdown.html',
})
export class PlayerBreakdown {
  protected readonly data = inject(StaticData);

  readonly player = input.required<MatchParticipant>();
  readonly participants = input.required<MatchParticipant[]>();
  readonly timeline = input.required<MatchTimeline>();

  protected readonly metrics = METRICS;
  protected readonly metric = signal<Metric>('gold');
  protected readonly skillKeys = ['Q', 'W', 'E', 'R'];

  /** Same lane on the other team; null when roles aren't assigned (ARAM, Arena). */
  protected readonly laneOpponent = computed(() => {
    const me = this.player();
    if (!me.position) return null;
    return this.participants().find((p) => p.teamId !== me.teamId && p.position === me.position) ?? null;
  });

  /** Who the chart compares against; resets to the lane opponent when a different player is selected. */
  protected readonly compareWith = linkedSignal<string | null>(() => this.laneOpponent()?.puuid ?? null);

  protected readonly others = computed(() => this.participants().filter((p) => p.puuid !== this.player().puuid));

  private readonly mine = computed(() => this.timeline().players.find((p) => p.puuid === this.player().puuid) ?? null);

  /** Purchases and sales grouped into shop visits. */
  protected readonly buildOrder = computed(() => {
    const groups: { time: number; items: ItemEvent[] }[] = [];
    for (const item of this.mine()?.items ?? []) {
      const last = groups[groups.length - 1];
      const prev = last?.items[last.items.length - 1];
      if (last && prev && item.timestamp - prev.timestamp <= SHOP_VISIT_GAP_MS) last.items.push(item);
      else groups.push({ time: item.timestamp, items: [item] });
    }
    return groups;
  });

  /** skillAt[level - 1] = skill slot (1-4) levelled at that level. */
  protected readonly skillOrder = computed(() => this.mine()?.skillOrder ?? []);
  protected readonly levels = computed(() => Array.from({ length: Math.max(18, this.skillOrder().length) }, (_, i) => i + 1));

  protected readonly series = computed<ChartSeries[]>(() => {
    const metric = METRICS.find((m) => m.id === this.metric())!;
    const toSeries = (puuid: string, color: string): ChartSeries | null => {
      const tl = this.timeline().players.find((p) => p.puuid === puuid);
      const who = this.participants().find((p) => p.puuid === puuid);
      if (!tl || !who) return null;
      return {
        name: `${who.riotId.split('#')[0]} (${who.championName})`,
        color,
        points: tl.frames.map((f) => ({ t: f.timestamp / 60000, v: metric.value(f) })),
      };
    };
    const compare = this.compareWith();
    return [toSeries(this.player().puuid, PLAYER_COLOR), compare ? toSeries(compare, COMPARE_COLOR) : null].filter(
      (s): s is ChartSeries => s !== null,
    );
  });

  protected readonly metricLabel = computed(() => METRICS.find((m) => m.id === this.metric())!.label);

  protected time(ms: number) {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  protected setCompare(value: string) {
    this.compareWith.set(value || null);
  }
}
