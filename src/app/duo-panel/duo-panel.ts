import { Component, computed, input } from '@angular/core';
import type { PlayerRow } from '../app';
import { duoStats } from '../insights';

/** Pairs of tracked friends: record when on the same team, compared with each one's games apart. */
@Component({
  selector: 'app-duo-panel',
  templateUrl: './duo-panel.html',
})
export class DuoPanel {
  readonly rows = input.required<PlayerRow[]>();
  readonly filterLabel = input('');

  protected readonly duos = computed(() =>
    duoStats(
      this.rows()
        .filter((r) => r.stats)
        .map((r) => ({ player: r.player, matches: r.stats!.matches })),
    ),
  );

  protected short(name: string) {
    return name.split('#')[0];
  }

  protected pct(rate: number | null) {
    return rate === null ? '—' : `${Math.round(rate * 100)}%`;
  }

  /** Percentage-point difference between together and apart, e.g. "+12". */
  protected diff(together: number, apart: number | null) {
    if (apart === null) return null;
    const d = Math.round((together - apart) * 100);
    return d === 0 ? null : d;
  }
}
