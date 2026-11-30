import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';

export interface ChartSeries {
  name: string;
  color: string;
  /** t = minutes since game start */
  points: { t: number; v: number }[];
}

const HEIGHT = 240;
const MARGIN = { top: 12, bottom: 26, left: 52 };

/** Line chart of a stat over game time (gold, CS, XP…), with crosshair tooltip and end-of-line labels. */
@Component({
  selector: 'app-timeline-chart',
  templateUrl: './timeline-chart.html',
})
export class TimelineChart {
  readonly series = input.required<ChartSeries[]>();
  readonly label = input('');
  readonly format = input<(v: number) => string>((v) => Math.round(v).toLocaleString());

  private readonly container = viewChild<ElementRef<HTMLElement>>('container');
  protected readonly width = signal(700);
  protected readonly height = HEIGHT;
  protected readonly margin = MARGIN;
  protected readonly hoverX = signal<number | null>(null);

  constructor() {
    const observer = new ResizeObserver(([entry]) => this.width.set(Math.max(320, entry.contentRect.width)));
    effect(() => {
      const el = this.container()?.nativeElement;
      if (el) observer.observe(el);
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected readonly directLabels = computed(() => this.series().length <= 4);
  protected readonly marginRight = computed(() => (this.directLabels() ? 120 : 12));
  protected readonly plotWidth = computed(() => this.width() - MARGIN.left - this.marginRight());
  protected readonly plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;

  private readonly maxT = computed(() => Math.max(1, ...this.series().flatMap((s) => s.points.map((p) => p.t))));

  /** Y axis from 0 to a "nice" max (1, 2 or 5 × 10ⁿ steps), about 5 gridlines. */
  protected readonly yScale = computed(() => {
    const max = Math.max(1, ...this.series().flatMap((s) => s.points.map((p) => p.v)));
    const rough = max / 5;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10;
    return { max: Math.ceil(max / step) * step, step };
  });

  protected x(t: number) {
    return MARGIN.left + (t / this.maxT()) * this.plotWidth();
  }

  protected y(v: number) {
    return MARGIN.top + (1 - v / this.yScale().max) * this.plotHeight;
  }

  protected readonly yTicks = computed(() => {
    const { max, step } = this.yScale();
    const ticks = [];
    for (let v = 0; v <= max + step / 2; v += step) ticks.push({ v, y: this.y(v), label: compact(v) });
    return ticks;
  });

  protected readonly xTicks = computed(() => {
    const maxT = this.maxT();
    const step = maxT > 40 ? 10 : 5;
    const ticks = [];
    for (let t = 0; t <= maxT; t += step) ticks.push({ t, x: this.x(t), label: `${t}:00` });
    return ticks;
  });

  protected readonly paths = computed(() =>
    this.series().map((s) => {
      const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${this.x(p.t).toFixed(1)},${this.y(p.v).toFixed(1)}`).join('');
      const last = s.points[s.points.length - 1];
      return { ...s, d, endY: last ? this.y(last.v) : 0 };
    }),
  );

  /** End labels, nudged apart so they don't overlap. */
  protected readonly endLabels = computed(() => {
    const labels = this.paths()
      .map((p) => ({ name: p.name.split(' (')[0], color: p.color, y: p.endY }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 15);
    return labels;
  });

  /** Nearest minute under the pointer and each series' value there. */
  protected readonly hover = computed(() => {
    const hx = this.hoverX();
    if (hx === null) return null;
    const t = ((hx - MARGIN.left) / this.plotWidth()) * this.maxT();
    const rows = this.series()
      .map((s) => {
        const p = s.points.reduce((best, cur) => (Math.abs(cur.t - t) < Math.abs(best.t - t) ? cur : best), s.points[0]);
        return p ? { name: s.name, color: s.color, point: p } : null;
      })
      .filter((r) => r !== null)
      .sort((a, b) => b.point.v - a.point.v);
    if (!rows.length) return null;
    const snapT = rows[0].point.t;
    return { x: this.x(snapT), t: snapT, rows, flip: this.x(snapT) > this.width() - 220 };
  });

  protected onMove(event: PointerEvent) {
    const x = event.clientX - (event.currentTarget as SVGElement).getBoundingClientRect().left;
    this.hoverX.set(x >= MARGIN.left && x <= MARGIN.left + this.plotWidth() ? x : null);
  }

  protected minute(t: number) {
    const m = Math.floor(t);
    return `${m}:${String(Math.round((t - m) * 60)).padStart(2, '0')}`;
  }
}

function compact(v: number) {
  return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v);
}
