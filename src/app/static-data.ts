import { Injectable, signal } from '@angular/core';

const CDN = 'https://ddragon.leagueoflegends.com/cdn';

interface Named {
  name: string;
  icon: string;
  description?: string;
}

/**
 * Riot Data Dragon static data: the current patch, plus names and icons for summoner spells,
 * runes and items. Spells and runes are small and load with the page; the item list is larger
 * and only loads the first time a match is opened.
 */
@Injectable({ providedIn: 'root' })
export class StaticData {
  readonly version = signal<string | null>(null);

  private readonly spells = signal<Record<number, Named>>({});
  private readonly runes = signal<Record<number, Named>>({});
  private readonly items = signal<Record<number, Named>>({});

  private base: Promise<string | null> | null = null;
  private itemsLoad: Promise<void> | null = null;

  /** Loads the patch version, summoner spells and runes (once). */
  load(): Promise<string | null> {
    this.base ??= (async () => {
      try {
        const versions: string[] = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json();
        const v = versions[0];
        this.version.set(v);
        await Promise.all([this.loadSpells(v), this.loadRunes(v)]);
        return v;
      } catch {
        return null;
      }
    })();
    return this.base;
  }

  /** Loads item names (once). */
  loadItems(): Promise<void> {
    this.itemsLoad ??= (async () => {
      const v = await this.load();
      if (!v) return;
      try {
        const json = await (await fetch(`${CDN}/${v}/data/en_US/item.json`)).json();
        const map: Record<number, Named> = {};
        for (const [id, item] of Object.entries<any>(json.data)) {
          map[Number(id)] = { name: item.name, icon: `${CDN}/${v}/img/item/${id}.png`, description: item.plaintext };
        }
        this.items.set(map);
      } catch {
        /* icons still work without names */
      }
    })();
    return this.itemsLoad;
  }

  championIcon(championName: string): string | null {
    const v = this.version();
    const id = championName === 'FiddleSticks' ? 'Fiddlesticks' : championName;
    return v ? `${CDN}/${v}/img/champion/${id}.png` : null;
  }

  itemIcon(id: number): string | null {
    const v = this.version();
    return v && id ? `${CDN}/${v}/img/item/${id}.png` : null;
  }

  itemName(id: number): string {
    const item = this.items()[id];
    return item ? (item.description ? `${item.name}: ${item.description}` : item.name) : `Item ${id}`;
  }

  spell(id: number): Named | null {
    return this.spells()[id] ?? null;
  }

  rune(id: number): Named | null {
    return this.runes()[id] ?? null;
  }

  private async loadSpells(v: string) {
    const json = await (await fetch(`${CDN}/${v}/data/en_US/summoner.json`)).json();
    const map: Record<number, Named> = {};
    for (const spell of Object.values<any>(json.data)) {
      map[Number(spell.key)] = { name: spell.name, icon: `${CDN}/${v}/img/spell/${spell.image.full}` };
    }
    this.spells.set(map);
  }

  private async loadRunes(v: string) {
    const trees: any[] = await (await fetch(`${CDN}/${v}/data/en_US/runesReforged.json`)).json();
    const map: Record<number, Named> = {};
    for (const tree of trees) {
      map[tree.id] = { name: tree.name, icon: `${CDN}/img/${tree.icon}` };
      for (const slot of tree.slots) {
        for (const rune of slot.runes) map[rune.id] = { name: rune.name, icon: `${CDN}/img/${rune.icon}` };
      }
    }
    this.runes.set(map);
  }
}
