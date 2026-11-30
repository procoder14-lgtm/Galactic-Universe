import { FACE_LAYER, TEXTURES, blockDef, itemDef } from '@galactic/shared';
import { textureDataUrl } from '../game/blockTextures';
import { itemSpriteUrl } from '../game/itemSprites';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Item icons: isometric textured cubes for blocks, 16×16 pixel-art sprites for everything else (drawn in code). */
export function ItemIcon({ item, count }: { item: string; count?: number }) {
  const d = itemDef(item);
  if (!d) return null;
  const c = hex(d.color);
  return (
    <span className="item-icon" title={d.name}>
      {d.kind === 'block' && d.places !== undefined && blockDef(d.places).plant ? (
        <img className="sprite" src={textureDataUrl(TEXTURES[FACE_LAYER[d.places * 3 + 1]])} alt="" draggable={false} />
      ) : d.kind === 'block' ? (
        <span className="cube" style={{ ['--c' as string]: c }}>
          {d.places !== undefined ? (
            <>
              <i style={{ backgroundImage: `url(${textureDataUrl(TEXTURES[FACE_LAYER[d.places * 3]])})` }} />
              <i style={{ backgroundImage: `url(${textureDataUrl(TEXTURES[FACE_LAYER[d.places * 3 + 1]])})` }} />
              <i style={{ backgroundImage: `url(${textureDataUrl(TEXTURES[FACE_LAYER[d.places * 3 + 1]])})` }} />
            </>
          ) : <><i /><i /><i /></>}
        </span>
      ) : (
        <img className="sprite" src={itemSpriteUrl(item)} alt="" draggable={false} />
      )}
      {count !== undefined && count > 1 && <span className="count">{count}</span>}
    </span>
  );
}
