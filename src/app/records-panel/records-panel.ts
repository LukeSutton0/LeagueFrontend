import { Component, computed, input, output } from '@angular/core';
import type { PlayerRow } from '../app';
import { records } from '../insights';

/** Best and worst games and streaks across all tracked friends; clicking one opens that match. */
@Component({
  selector: 'app-records-panel',
  templateUrl: './records-panel.html',
})
export class RecordsPanel {
  readonly rows = input.required<PlayerRow[]>();
  readonly filterLabel = input('');
  readonly openMatch = output<{ playerId: string; matchId: string }>();

  private readonly all = computed(() =>
    records(
      this.rows()
        .filter((r) => r.stats && r.state.status === 'ready')
        .map((r) => ({
          player: r.player,
          matches: r.stats!.matches,
          lpChanges: r.state.status === 'ready' ? r.state.summary.lpChanges : [],
        })),
    ),
  );

  protected readonly fame = computed(() => this.all().filter((r) => r.kind === 'fame'));
  protected readonly shame = computed(() => this.all().filter((r) => r.kind === 'shame'));

  protected short(name: string) {
    return name.split('#')[0];
  }
}
