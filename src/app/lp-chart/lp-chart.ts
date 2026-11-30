import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { LeagueApi, LpHistory, LpPoint, TrackedPlayer, errorMessage } from '../league-api';

/** Categorical series colors (dark mode), assigned by the order players were added, never cycled. */
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OVERFLOW_COLOR = '#7a7a7a';

const TIERS = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond'];
const DIVISIONS = ['IV', 'III', 'II', 'I'];
const APEX_BASE = 2800; // Master 0 LP on the absolute scale (see RankHelper.cs)

const HEIGHT = 300;
const MARGIN = { top: 16, bottom: 28, left: 92 };
const DAY = 86_400_000;

interface Series {
  id: string;
  name: string;
  color: string;
  points: LpPoint[];
  path: string;
  endY: number;
}

export function lpLabel(abs: number, withLp = true): string {
  if (abs >= APEX_BASE) return `Master+ ${abs - APEX_BASE} LP`;
  const tier = TIERS[Math.floor(abs / 400)] ?? '';
  const division = DIVISIONS[Math.floor((abs % 400) / 100)];
  return withLp ? `${tier} ${division} · ${abs % 100} LP` : `${tier} ${division}`;
}

@Component({
  selector: 'app-lp-chart',
  templateUrl: './lp-chart.html',
})
export class LpChart {
  private readonly api = inject(LeagueApi);

  /** Tracked players in the order they were added; fixes each player's color. */
  readonly players = input.required<TrackedPlayer[]>();
  /** Bump to reload (e.g. after the dashboard's Refresh button). */
  readonly refreshKey = input(0);

  protected readonly queueType = signal<'RANKED_SOLO_5x5' | 'RANKED_FLEX_SR'>('RANKED_SOLO_5x5');
  protected readonly days = signal(30);
  protected readonly ranges = [
    { days: 7, label: '7 days' },
    { days: 30, label: '30 days' },
    { days: 0, label: 'All time' },
  ];
  protected readonly showTable = signal(false);

  protected readonly history = signal<LpHistory[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly now = signal(Date.now());

  private readonly container = viewChild<ElementRef<HTMLElement>>('container');
  protected readonly width = signal(800);
  protected readonly height = HEIGHT;
  protected readonly margin = MARGIN;
  protected readonly lpLabel = lpLabel;

  protected readonly hoverX = signal<number | null>(null);

  constructor() {
    effect((onCleanup) => {
      const queueType = this.queueType();
      const days = this.days();
      this.players().length; // reload when players are added/removed
      this.refreshKey();
      this.loading.set(true);
      const sub = this.api.getLpHistory(queueType, days).subscribe({
        next: (h) => {
          this.history.set(h);
          this.error.set(null);
          this.loading.set(false);
          this.now.set(Date.now());
        },
        error: (err) => {
          this.error.set(errorMessage(err));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    const observer = new ResizeObserver(([entry]) => this.width.set(Math.max(320, entry.contentRect.width)));
    effect(() => {
      const el = this.container()?.nativeElement;
      if (el) observer.observe(el);
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  private readonly withPoints = computed(() => this.history().filter((h) => h.points.length > 0));

  /** Direct labels at the line ends only while there are few enough series to keep them legible. */
  protected readonly directLabels = computed(() => this.withPoints().length <= 4);
  protected readonly marginRight = computed(() => (this.directLabels() ? 130 : 16));
  protected readonly plotWidth = computed(() => this.width() - MARGIN.left - this.marginRight());
  protected readonly plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;

  protected readonly xDomain = computed<[number, number]>(() => {
    const now = this.now();
    if (this.days() > 0) return [now - this.days() * DAY, now];
    const first = Math.min(...this.withPoints().map((h) => h.points[0].timestamp), now - DAY);
    return [first, now];
  });

  /** Y range snapped to division (100) or tier (400) boundaries so gridlines land on real ranks. */
  protected readonly yScale = computed(() => {
    const values = this.withPoints().flatMap((h) => h.points.map((p) => p.absoluteLp));
    if (!values.length) return { min: 0, max: 100, step: 100 };
    let min = Math.min(...values);
    let max = Math.max(...values);
    const step = max - min > 700 ? 400 : 100;
    min = Math.floor((min - 10) / step) * step;
    max = Math.ceil((max + 10) / step) * step;
    if (max - min < 200) max = min + 200;
    return { min: Math.max(0, min), max, step };
  });

  protected x(t: number) {
    const [a, b] = this.xDomain();
    return MARGIN.left + ((t - a) / (b - a || 1)) * this.plotWidth();
  }

  protected y(v: number) {
    const { min, max } = this.yScale();
    return MARGIN.top + (1 - (v - min) / (max - min)) * this.plotHeight;
  }

  protected readonly yTicks = computed(() => {
    const { min, max, step } = this.yScale();
    const ticks: { v: number; label: string; y: number }[] = [];
    for (let v = min; v <= max; v += step) {
      const label = v >= APEX_BASE ? `Master+ ${v - APEX_BASE}` : step === 400 ? TIERS[v / 400] ?? '' : lpLabel(v, false);
      ticks.push({ v, label, y: this.y(v) });
    }
    return ticks;
  });

  protected readonly xTicks = computed(() => {
    const [a, b] = this.xDomain();
    const span = b - a;
    const count = Math.max(2, Math.min(6, Math.floor(this.plotWidth() / 120)));
    const fmt: Intl.DateTimeFormatOptions =
      span <= 2 * DAY ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' };
    return Array.from({ length: count + 1 }, (_, i) => {
      const t = a + (span * i) / count;
      return { x: this.x(t), label: new Date(t).toLocaleString(undefined, fmt) };
    });
  });

  protected readonly series = computed<Series[]>(() => {
    const order = this.players().map((p) => p.id);
    const now = this.now();
    return this.withPoints().map((h) => {
      const index = order.indexOf(h.playerId);
      const color = index >= 0 && index < SERIES.length ? SERIES[index] : OVERFLOW_COLOR;
      // Step line: LP only changes when a game finishes, so hold each value until the next snapshot.
      let path = `M${this.x(h.points[0].timestamp)},${this.y(h.points[0].absoluteLp)}`;
      for (const p of h.points.slice(1)) path += `H${this.x(p.timestamp)}V${this.y(p.absoluteLp)}`;
      path += `H${this.x(now)}`;
      const last = h.points[h.points.length - 1];
      return { id: h.playerId, name: h.name, color, points: h.points, path, endY: this.y(last.absoluteLp) };
    });
  });

  /** End-of-line labels, nudged apart vertically so they never overlap. */
  protected readonly endLabels = computed(() => {
    const labels = this.series()
      .map((s) => ({ id: s.id, name: shortName(s.name), color: s.color, y: s.endY }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) {
      labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 16);
    }
    return labels;
  });

  protected readonly hover = computed(() => {
    const hx = this.hoverX();
    if (hx === null) return null;
    const [a, b] = this.xDomain();
    const t = a + ((hx - MARGIN.left) / this.plotWidth()) * (b - a);
    const rows = this.series()
      .map((s) => {
        const point = [...s.points].reverse().find((p) => p.timestamp <= t);
        return point ? { name: s.name, color: s.color, point } : null;
      })
      .filter((r) => r !== null)
      .sort((p, q) => q.point.absoluteLp - p.point.absoluteLp);
    if (!rows.length) return null;
    const flip = hx > this.width() - 240;
    return { x: hx, t, rows, flip };
  });

  /** Summary for the table view and the legend. */
  protected readonly tableRows = computed(() =>
    this.series().map((s) => {
      const first = s.points[0];
      const last = s.points[s.points.length - 1];
      return {
        name: s.name,
        color: s.color,
        current: last,
        change: last.absoluteLp - first.absoluteLp,
        games: last.wins + last.losses - (first.wins + first.losses),
      };
    }),
  );

  protected onMove(event: PointerEvent) {
    const svg = event.currentTarget as SVGElement;
    const x = event.clientX - svg.getBoundingClientRect().left;
    this.hoverX.set(x >= MARGIN.left && x <= MARGIN.left + this.plotWidth() ? x : null);
  }

  protected formatTime(t: number) {
    return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  protected signed(n: number) {
    return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0';
  }

  protected setQueue(value: string) {
    this.queueType.set(value as 'RANKED_SOLO_5x5' | 'RANKED_FLEX_SR');
  }
}

function shortName(riotId: string) {
  return riotId.split('#')[0];
}
