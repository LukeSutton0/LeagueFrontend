import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { championStats, roleStats, todaySession } from '../insights';
import type { PlayerRow } from '../app';
import { RankedEntry } from '../league-api';
import { championIconUrl, formatLp, profileIconUrl, queueName, rankedLabel, timeAgo } from '../stats';

@Component({
  selector: 'app-player-card',
  imports: [DecimalPipe],
  templateUrl: './player-card.html',
})
export class PlayerCard {
  readonly row = input.required<PlayerRow>();
  readonly ddragonVersion = input<string | null>(null);
  readonly remove = output<void>();
  readonly retry = output<void>();
  /** A match row was clicked; carries the match id. */
  readonly openMatch = output<string>();

  protected readonly queueName = queueName;
  protected readonly timeAgo = timeAgo;
  protected readonly rankedLabel = rankedLabel;
  protected readonly formatLp = formatLp;

  protected readonly tab = signal<'matches' | 'champions' | 'roles'>('matches');

  /** Games since midnight (following the queue filter), with their LP. */
  protected readonly today = computed(() => todaySession(this.row().stats?.matches ?? [], this.summary()?.lpChanges ?? []));
  protected readonly champions = computed(() => championStats(this.row().stats?.matches ?? []));
  protected readonly roles = computed(() => roleStats(this.row().stats?.matches ?? []));

  protected readonly summary = computed(() => {
    const state = this.row().state;
    return state.status === 'ready' ? state.summary : null;
  });

  protected readonly rankedQueues = computed(() => {
    const ranked = this.summary()?.ranked ?? [];
    return [
      { label: 'Solo/Duo', entry: ranked.find((r) => r.queueType === 'RANKED_SOLO_5x5') },
      { label: 'Flex', entry: ranked.find((r) => r.queueType === 'RANKED_FLEX_SR') },
    ];
  });

  protected readonly avatarUrl = computed(() => {
    const version = this.ddragonVersion();
    const icon = this.summary()?.profileIconId;
    return version && icon != null ? profileIconUrl(version, icon) : null;
  });

  protected champIcon(championName: string) {
    const version = this.ddragonVersion();
    return version ? championIconUrl(version, championName) : null;
  }

  protected seasonWinRate(entry: RankedEntry) {
    const total = entry.wins + entry.losses;
    return total ? entry.wins / total : 0;
  }

  protected duration(seconds: number) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
}
