import { itemDef, type InventorySnapshot } from '@galactic/shared';

export interface Stack { item: string; count: number }

/** 36 backpack/hotbar slots + 1 offhand (left hand) slot at index 36. */
export const INVENTORY_SIZE = 37;
export const OFFHAND_SLOT = 36;
export const HOTBAR_SIZE = 9;

export class Inventory {
  slots: (Stack | null)[];
  selected = 0;

  constructor(size = INVENTORY_SIZE) {
    this.slots = new Array(size).fill(null);
  }

  /** Adds items, filling existing stacks then empty slots (hotbar first). Returns leftover. */
  add(item: string, count: number): number {
    const def = itemDef(item);
    if (!def || count <= 0) return count;
    for (const s of this.slots) {
      if (count === 0) break;
      if (s && s.item === item && s.count < def.stack) {
        const n = Math.min(count, def.stack - s.count);
        s.count += n;
        count -= n;
      }
    }
    for (let i = 0; i < this.slots.length && count > 0; i++) {
      if (i === OFFHAND_SLOT) continue; // new pickups never land in the left hand
      if (!this.slots[i]) {
        const n = Math.min(count, def.stack);
        this.slots[i] = { item, count: n };
        count -= n;
      }
    }
    return count;
  }

  count(item: string): number {
    let n = 0;
    for (const s of this.slots) if (s && s.item === item) n += s.count;
    return n;
  }

  /** Removes exactly `count` or nothing. */
  remove(item: string, count: number): boolean {
    if (this.count(item) < count) return false;
    for (let i = this.slots.length - 1; i >= 0 && count > 0; i--) {
      const s = this.slots[i];
      if (s && s.item === item) {
        const n = Math.min(count, s.count);
        s.count -= n;
        count -= n;
        if (s.count === 0) this.slots[i] = null;
      }
    }
    return true;
  }

  removeFromSlot(index: number, count = 1): Stack | null {
    const s = this.slots[index];
    if (!s) return null;
    const n = Math.min(count, s.count);
    s.count -= n;
    if (s.count === 0) this.slots[index] = null;
    return { item: s.item, count: n };
  }

  get selectedStack(): Stack | null {
    return this.slots[this.selected];
  }

  get offhand(): Stack | null {
    return this.slots[OFFHAND_SLOT] ?? null;
  }

  swap(a: number, b: number): void {
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= this.slots.length || b >= this.slots.length) return;
    const t = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = t;
  }

  snapshot(): InventorySnapshot {
    return this.slots.map((s) => (s ? { ...s } : null));
  }

  load(snap: InventorySnapshot): void {
    this.slots = new Array(Math.max(this.slots.length, snap.length)).fill(null);
    snap.forEach((s, i) => {
      if (s && itemDef(s.item) && s.count > 0) this.slots[i] = { item: s.item, count: Math.floor(s.count) };
    });
  }
}
