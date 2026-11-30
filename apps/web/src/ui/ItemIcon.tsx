import { itemDef } from '@galactic/shared';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Item icons are drawn with CSS (isometric cube for blocks, glyphs for others) — zero image downloads. */
export function ItemIcon({ item, count }: { item: string; count?: number }) {
  const d = itemDef(item);
  if (!d) return null;
  const c = hex(d.color);
  const glyph = d.kind === 'weapon' ? (d.ammo ? '✶' : '⚔') : d.kind === 'tool' ? (item === 'hoe' ? '⚒' : '⛏') : d.kind === 'food' ? '🍞' : d.kind === 'seed' ? '❀' : d.kind === 'material' ? '◆' : null;
  return (
    <span className="item-icon" title={d.name}>
      {d.kind === 'block' ? (
        <span className="cube" style={{ ['--c' as string]: c }}><i /><i /><i /></span>
      ) : (
        <span className="glyph" style={{ color: c }}>{glyph}</span>
      )}
      {count !== undefined && count > 1 && <span className="count">{count}</span>}
    </span>
  );
}
