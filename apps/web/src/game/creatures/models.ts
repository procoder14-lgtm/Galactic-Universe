import type { CreatureKind } from '@galactic/game-core';
import { box, glowBox, mirror, shadeHex as sh, type BoxDef, type ModelDef } from './rig';

/**
 * Original voxel designs for every creature, mob and droid (blocky, but with faces, joints, panels,
 * fur/plating layers, glowing eyes and energy parts). Forward is −Z; the origin is between the feet.
 * Each model names its parts so the animator can move them (see animate.ts).
 */
export type Archetype = 'quad' | 'hexapod' | 'biped' | 'hover' | 'roller' | 'treads' | 'manta' | 'golem' | 'fish' | 'hopper';
export interface Model extends ModelDef { arch: Archetype }

const P = (name: string, pivot: [number, number, number], boxes: BoxDef[], parent?: string) => ({ name, pivot, boxes, parent });

// ───────── Grazer: shaggy six-horned herd beast ─────────
const GRAZER_PAL = [
  { fur: 0xc8a878, dark: 0x8a6a48, belly: 0xe8d8b8, horn: 0x6fd0ff },  // plains
  { fur: 0xe8eef4, dark: 0xb8c4d0, belly: 0xffffff, horn: 0x9ae8ff },  // shaggy Glacius
  { fur: 0x8a96a8, dark: 0x5a6478, belly: 0xc8d0dc, horn: 0xa8ff9a },  // slate
  { fur: 0xe8c050, dark: 0xb88a28, belly: 0xfff0b0, horn: 0xffd040 },  // rare golden
];
function grazer(v: number): Model {
  const c = GRAZER_PAL[v] ?? GRAZER_PAL[0];
  const leg = (x: number, z: number, n: string) => P(n, [x, 0.5, z], [box(0.22, 0.5, 0.22, 0, -0.22, 0, c.dark), box(0.26, 0.1, 0.26, 0, -0.46, 0, 0x3a2a1a), box(0.25, 0.14, 0.25, 0, -0.02, 0, c.fur)]);
  return {
    arch: 'quad', machine: false,
    parts: [
      P('body', [0, 0.78, 0], [
        box(0.86, 0.58, 1.25, 0, 0, 0, c.fur), box(0.9, 0.2, 1.1, 0, 0.32, 0.05, sh(c.fur, 1.08)),   // back fur layer
        box(0.6, 0.26, 0.55, 0, 0.44, -0.2, c.dark),                                                   // hump
        box(0.7, 0.12, 1.0, 0, -0.3, 0, c.belly),                                                       // belly
        ...mirror([box(0.08, 0.36, 0.9, 0.45, -0.12, 0.02, sh(c.fur, 0.9))]),                           // shaggy flanks
        ...(v === 1 ? mirror([box(0.1, 0.25, 1.1, 0.47, -0.36, 0, 0xffffff)]) : []),                    // extra fringe (Glacius)
      ]),
      P('head', [0, 0.95, -0.62], [
        box(0.48, 0.44, 0.48, 0, 0.02, -0.18, c.fur), box(0.36, 0.26, 0.24, 0, -0.08, -0.48, c.belly),   // skull + muzzle
        ...mirror([box(0.05, 0.05, 0.03, 0.08, -0.06, -0.61, 0x2a1a10)]),                               // nostrils
        ...mirror([box(0.1, 0.1, 0.04, 0.17, 0.08, -0.43, 0xffffff), box(0.05, 0.07, 0.03, 0.18, 0.07, -0.455, 0x101018)]), // eyes
        ...mirror([box(0.16, 0.08, 0.06, 0.29, 0.14, -0.1, c.dark, { r: [0, 0, -0.4] })]),            // ears
        ...mirror([glowBox(0.07, 0.24, 0.07, 0.14, 0.32, -0.2, c.horn, 1.4, { r: [0.3, 0, -0.3] }), glowBox(0.05, 0.16, 0.05, 0.08, 0.3, -0.04, c.horn, 1.2, { r: [-0.2, 0, -0.2] })]),
        glowBox(0.06, 0.18, 0.06, 0, 0.32, -0.32, c.horn, 1.4),
      ], 'body'),
      P('tail', [0, 0.95, 0.62], [box(0.1, 0.1, 0.28, 0, -0.04, 0.12, c.dark), box(0.16, 0.18, 0.14, 0, -0.1, 0.3, sh(c.fur, 0.8))]),
      leg(-0.28, -0.42, 'legFL'), leg(0.28, -0.42, 'legFR'), leg(-0.28, 0.42, 'legBL'), leg(0.28, 0.42, 'legBR'),
    ],
  };
}

// ───────── Vulpin: fox-like critter with a glowing tail tip ─────────
const VULPIN_PAL = [
  { fur: 0xd8743a, dark: 0xa8502a, cream: 0xf4e0c0, tip: 0xffe6a0, eye: 0x40ffd0 },
  { fur: 0xf0f4f8, dark: 0xc8d0dc, cream: 0xffffff, tip: 0xa8e8ff, eye: 0x58a8ff },  // arctic
  { fur: 0x6a3aa8, dark: 0x4a2878, cream: 0xd8c0ff, tip: 0xff7ae8, eye: 0xff7ae8 },  // rare glowing night vulpin
];
function vulpin(v: number): Model {
  const c = VULPIN_PAL[v] ?? VULPIN_PAL[0];
  const leg = (x: number, z: number, n: string) => P(n, [x, 0.3, z], [box(0.1, 0.28, 0.1, 0, -0.14, 0, c.dark), box(0.12, 0.05, 0.14, 0, -0.28, -0.02, 0x2a1a14)]);
  return {
    arch: 'quad', machine: false,
    parts: [
      P('body', [0, 0.42, 0], [box(0.36, 0.3, 0.62, 0, 0, 0, c.fur), box(0.3, 0.16, 0.5, 0, -0.1, -0.02, c.cream), box(0.3, 0.2, 0.14, 0, 0, -0.32, c.cream), box(0.38, 0.06, 0.4, 0, 0.16, 0.04, c.dark)]),
      P('head', [0, 0.6, -0.36], [
        box(0.34, 0.28, 0.3, 0, 0.02, -0.06, c.fur), box(0.16, 0.12, 0.18, 0, -0.04, -0.27, c.cream), box(0.06, 0.05, 0.03, 0, -0.01, -0.37, 0x141414),
        ...mirror([glowBox(0.06, 0.06, 0.02, 0.09, 0.06, -0.215, c.eye, 1.3)]),
        ...mirror([box(0.1, 0.18, 0.05, 0.11, 0.24, -0.02, c.dark), box(0.06, 0.11, 0.02, 0.11, 0.23, -0.05, 0xffd8c0)]),
        ...mirror([box(0.08, 0.1, 0.12, 0.17, -0.05, -0.08, c.cream)]),   // cheek tufts
      ], 'body'),
      P('tail', [0, 0.5, 0.3], [box(0.18, 0.18, 0.36, 0, 0.04, 0.18, c.fur), box(0.2, 0.2, 0.16, 0, 0.06, 0.38, sh(c.fur, 1.1)), glowBox(0.17, 0.17, 0.12, 0, 0.08, 0.5, c.tip, 1.5)]),
      leg(-0.12, -0.22, 'legFL'), leg(0.12, -0.22, 'legFR'), leg(-0.12, 0.22, 'legBL'), leg(0.12, 0.22, 'legBR'),
    ],
  };
}

// ───────── Scuttler: armoured crystal crab ─────────
const SCUT_PAL = [
  { shell: 0x5a2a8a, body: 0x2a1a3a, crys: 0xc07aff, eye: 0xff4a3a },
  { shell: 0x8a3a24, body: 0x3a1a14, crys: 0xff7a3a, eye: 0xffd04a },   // Rubra
  { shell: 0x1a5a5a, body: 0x0e2a30, crys: 0x5affe0, eye: 0xff5ab0 },   // Umbra
];
function scuttler(v: number): Model {
  const c = SCUT_PAL[v] ?? SCUT_PAL[0];
  const legs = [-0.25, 0.02, 0.28].flatMap((z, i) => [-1, 1].map((sx) => P(`leg${i}${sx < 0 ? 'L' : 'R'}`, [sx * 0.36, 0.42, z], [
    box(0.34, 0.08, 0.08, sx * 0.17, 0.05, 0, c.body, { r: [0, 0, sx * 0.5] }), box(0.08, 0.34, 0.08, sx * 0.34, -0.14, 0, sh(c.shell, 0.8)),
  ])));
  return {
    arch: 'hexapod', machine: false,
    parts: [
      P('body', [0, 0.45, 0], [
        box(0.82, 0.3, 0.86, 0, 0, 0, c.body), box(0.7, 0.14, 0.76, 0, 0.2, 0.02, c.shell), box(0.56, 0.08, 0.6, 0, 0.3, 0.02, sh(c.shell, 1.2)),
        ...mirror([box(0.1, 0.12, 0.7, 0.38, 0.12, 0.02, sh(c.shell, 0.85))]),   // plate rims
        ...[[-0.18, 0.38, 0.12], [0.16, 0.42, -0.08], [0.02, 0.46, 0.22], [-0.05, 0.4, -0.2]].map(([x, y, z], i) => glowBox(0.09, 0.18 + i * 0.03, 0.09, x, y, z, c.crys, 1.5, { r: [0.2 * i, 0, 0.3 - i * 0.2] })),
        box(0.4, 0.12, 0.08, 0, 0.02, -0.46, c.body),
      ]),

      P('eyes', [0, 0.62, -0.38], [...mirror([box(0.05, 0.22, 0.05, 0.14, 0.08, 0, c.body), glowBox(0.09, 0.09, 0.09, 0.14, 0.22, 0, c.eye, 1.8)])], 'body'),
      P('clawL', [-0.32, 0.42, -0.42], [box(0.12, 0.12, 0.3, 0, 0, -0.1, c.shell), box(0.2, 0.18, 0.16, 0, 0.02, -0.3, sh(c.shell, 1.15)), box(0.06, 0.06, 0.14, 0.05, -0.08, -0.38, c.body)]),
      P('clawR', [0.32, 0.42, -0.42], [box(0.12, 0.12, 0.3, 0, 0, -0.1, c.shell), box(0.2, 0.18, 0.16, 0, 0.02, -0.3, sh(c.shell, 1.15)), box(0.06, 0.06, 0.14, -0.05, -0.08, -0.38, c.body)]),
      ...legs,
    ],
  };
}

// ───────── Stalker: gaunt night hunter ─────────
function stalker(v: number): Model {
  const skin = v === 1 ? 0x8a8e98 : 0x1c1f2a, dark = v === 1 ? 0x5a5e68 : 0x111319, eye = v === 1 ? 0xff5a5a : 0x5cffc8;
  return {
    arch: 'biped', machine: false,
    parts: [
      P('body', [0, 0.95, 0], [
        box(0.5, 0.78, 0.34, 0, 0.32, 0.04, skin, { r: [0.25, 0, 0] }), box(0.4, 0.2, 0.3, 0, -0.04, 0.02, dark),
        ...[0, 1, 2, 3].map((i) => box(0.06, 0.16, 0.08, 0, 0.18 + i * 0.16, 0.24 + i * 0.03, dark, { r: [-0.5, 0, 0] })), // spine ridges
        ...mirror([box(0.08, 0.16, 0.06, 0.2, 0.5, 0.18, dark, { r: [-0.3, 0, 0.4] })]),
      ]),
      P('head', [0, 1.78, -0.12], [
        box(0.38, 0.34, 0.44, 0, 0.02, -0.06, skin), box(0.3, 0.12, 0.2, 0, -0.14, -0.26, dark),
        ...mirror([glowBox(0.12, 0.05, 0.03, 0.1, 0.06, -0.29, eye, 2), box(0.05, 0.16, 0.05, 0.12, -0.24, -0.26, 0xd8d0c0, { r: [0.3, 0, 0] })]), // eyes, mandibles
        ...mirror([box(0.06, 0.22, 0.06, 0.14, 0.24, 0.06, dark, { r: [-0.6, 0, 0.3] })]),
      ], 'body'),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'armL' : 'armR', [sx * 0.33, 1.55, -0.05], [
        box(0.12, 0.5, 0.12, 0, -0.25, 0, skin), box(0.1, 0.46, 0.1, 0, -0.68, -0.04, dark),
        ...[-0.04, 0.04].map((dx) => box(0.03, 0.18, 0.03, dx, -0.98, -0.08, 0xe8e0d0, { r: [0.4, 0, 0] })),     // claws
      ])),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.15, 0.88, 0.02], [
        box(0.16, 0.46, 0.18, 0, -0.2, -0.04, skin, { r: [-0.3, 0, 0] }), box(0.13, 0.46, 0.14, 0, -0.62, 0.06, dark, { r: [0.25, 0, 0] }), box(0.18, 0.06, 0.26, 0, -0.85, -0.05, dark),
      ])),
    ],
  };
}

// ───────── Brute: armoured charger with a glowing core ─────────
function brute(v: number): Model {
  const hide = v === 1 ? 0x5a4a6a : 0x4a3a34, plate = v === 1 ? 0x2a2440 : 0x2a2d38, core = 0xff8a3a;
  return {
    arch: 'biped', machine: false,
    parts: [
      P('body', [0, 1.3, 0], [
        box(1.1, 0.9, 0.8, 0, 0.05, 0, hide), box(1.24, 0.5, 0.22, 0, 0.12, -0.45, plate), box(1.3, 0.24, 0.9, 0, 0.5, 0.02, plate),
        ...mirror([box(0.36, 0.3, 0.6, 0.62, 0.48, 0, sh(plate, 1.2))]),                       // shoulder plates
        glowBox(0.32, 0.32, 0.06, 0, 0.12, -0.57, core, 2), glowBox(0.5, 0.06, 0.04, 0, -0.12, -0.57, core, 1.4),
        ...[0, 1, 2].map((i) => box(0.12, 0.2, 0.12, -0.3 + i * 0.3, 0.72, 0.3, 0xd8c8a0, { r: [-0.5, 0, 0] })), // back horns
      ]),
      P('head', [0, 1.95, -0.22], [
        box(0.52, 0.42, 0.5, 0, 0, -0.04, plate), box(0.4, 0.14, 0.12, 0, -0.06, -0.3, hide),
        ...mirror([glowBox(0.1, 0.06, 0.03, 0.12, 0.04, -0.3, core, 2), box(0.1, 0.3, 0.1, 0.3, 0.22, -0.02, 0xe8dcc0, { r: [0, 0, -0.5] })]),
      ], 'body'),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'armL' : 'armR', [sx * 0.75, 1.75, 0], [
        box(0.4, 0.62, 0.45, 0, -0.3, 0, hide), box(0.44, 0.2, 0.48, 0, -0.08, 0, plate), box(0.52, 0.4, 0.52, 0, -0.82, -0.04, plate),
        ...[-0.14, 0, 0.14].map((dx) => box(0.08, 0.08, 0.1, dx, -0.84, -0.32, 0x8a8e98)),
      ])),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.35, 0.9, 0], [box(0.36, 0.6, 0.42, 0, -0.28, 0, plate), box(0.4, 0.3, 0.5, 0, -0.74, -0.04, hide)])),
    ],
  };
}

// ───────── Warden: crystal golem boss ─────────
function warden(): Model {
  const rock = 0x3a4a5c, dark = 0x26323e, crys = 0x58e0ff;
  const spikes: [number, number, number, number][] = [[-0.5, 0.75, 0.25, 0.55], [0.45, 0.85, 0.15, 0.7], [0, 0.85, 0.4, 0.5], [-0.25, 0.6, 0.5, 0.4], [0.3, 0.6, 0.45, 0.35]];
  return {
    arch: 'golem', machine: false,
    parts: [
      P('body', [0, 1.5, 0], [
        box(1.5, 1.4, 1.0, 0, 0, 0, rock), box(1.2, 0.5, 0.2, 0, 0.1, -0.55, dark), box(1.6, 0.3, 1.1, 0, -0.62, 0, dark),
        glowBox(0.4, 0.4, 0.08, 0, 0.15, -0.66, crys, 2.2),
        ...spikes.map(([x, y, z, s], i) => glowBox(0.22, s, 0.22, x, y + s / 2, z, crys, 1.6, { r: [0.2 * (i % 2 ? 1 : -1), 0, x * 0.5] })),
      ]),
      P('head', [0, 2.35, -0.05], [box(0.8, 0.66, 0.8, 0, 0.1, 0, dark), glowBox(0.6, 0.12, 0.05, 0, 0.14, -0.42, crys, 2.4), glowBox(0.16, 0.36, 0.16, 0, 0.6, 0.05, crys, 1.6)], 'body'),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'armL' : 'armR', [sx * 0.98, 2.1, 0], [box(0.42, 0.75, 0.46, 0, -0.35, 0, rock), box(0.56, 0.56, 0.56, 0, -1.0, 0, dark), glowBox(0.18, 0.26, 0.18, sx * 0.1, -0.64, 0.24, crys, 1.4)])),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.45, 0.85, 0], [box(0.46, 0.86, 0.52, 0, -0.42, 0, dark), box(0.54, 0.14, 0.6, 0, -0.8, -0.04, rock)])),
    ],
  };
}

// ───────── Gun drone (hostile, flying) ─────────
function drone(v: number): Model {
  const hull = v === 1 ? 0x1e2028 : 0x3a3f50, trim = v === 1 ? 0xff8a2a : 0xd04a3a, eye = v === 1 ? 0xffa040 : 0xff3a3a;
  const rotor = (x: number, z: number, n: string) => P(n, [x, 0.42, z], [box(0.06, 0.08, 0.06, 0, 0, 0, 0x22252f), box(0.42, 0.02, 0.06, 0, 0.05, 0, 0x8a93a8), box(0.06, 0.02, 0.42, 0, 0.05, 0, 0x8a93a8)]);
  return {
    arch: 'hover', machine: true,
    parts: [
      P('body', [0, 0.3, 0], [
        box(0.62, 0.3, 0.62, 0, 0, 0, hull), box(0.46, 0.12, 0.46, 0, 0.2, 0, sh(hull, 1.25)), box(0.66, 0.06, 0.66, 0, -0.05, 0, trim),
        glowBox(0.24, 0.12, 0.04, 0, 0.02, -0.33, eye, 2), box(0.3, 0.2, 0.04, 0, 0.02, -0.315, 0x101218),
        ...mirror([box(0.06, 0.06, 0.4, 0.14, -0.14, -0.24, 0x22252f), glowBox(0.04, 0.04, 0.02, 0.14, -0.14, -0.45, eye, 1.6)]),   // twin guns
        glowBox(0.36, 0.04, 0.36, 0, -0.18, 0, 0xff6a4a, 1.3), box(0.03, 0.26, 0.03, 0.18, 0.3, 0.18, 0x8a93a8),
        ...mirror([box(0.36, 0.06, 0.08, 0.36, 0.06, -0.2, hull), box(0.36, 0.06, 0.08, 0.36, 0.06, 0.2, hull)]),
      ]),
      rotor(-0.48, -0.48, 'rotor0'), rotor(0.48, -0.48, 'rotor1'), rotor(-0.48, 0.48, 'rotor2'), rotor(0.48, 0.48, 'rotor3'),
    ],
  };
}

// ───────── Rollo: rolling scout droid ─────────
function rollo(): Model {
  const teal = 0x2a9a8c, white = 0xe8eef4, orange = 0xffb040;
  const ring: BoxDef[] = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ring.push(box(0.14, 0.14, 0.05, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0, white, { r: [0, 0, a] })); }
  return {
    arch: 'roller', machine: true,
    parts: [
      P('ball', [0, 0.32, 0], [
        box(0.56, 0.56, 0.56, 0, 0, 0, teal), box(0.6, 0.48, 0.48, 0, 0, 0, sh(teal, 1.1)), box(0.48, 0.6, 0.48, 0, 0, 0, sh(teal, 0.95)), box(0.48, 0.48, 0.6, 0, 0, 0, teal),
        ...ring.map((b) => ({ ...b, p: [b.p[2] + 0.31, b.p[1], b.p[0]] as [number, number, number], r: [b.r![2], 0, 0] as [number, number, number] })),
        ...ring.map((b) => ({ ...b, p: [b.p[2] - 0.31, b.p[1], b.p[0]] as [number, number, number], r: [b.r![2], 0, 0] as [number, number, number] })),
        ...mirror([box(0.04, 0.16, 0.16, 0.33, 0, 0, orange)]),
      ]),
      P('head', [0, 0.72, 0], [
        box(0.36, 0.16, 0.32, 0, 0.02, 0, white), box(0.28, 0.08, 0.26, 0, 0.12, 0.02, sh(white, 0.9)), box(0.2, 0.08, 0.06, 0, 0.01, -0.17, 0x101820),
        glowBox(0.1, 0.05, 0.02, 0, 0.01, -0.205, 0x58e0ff, 2), glowBox(0.03, 0.03, 0.02, 0.11, 0.03, -0.165, 0xff4a4a, 1.6),
        box(0.02, 0.2, 0.02, 0.1, 0.24, 0.06, 0x8a93a8), glowBox(0.04, 0.04, 0.04, 0.1, 0.35, 0.06, 0xffb040, 1.6),
      ]),
    ],
  };
}

// ───────── Tinker: repair droid on treads ─────────
function tinker(): Model {
  const yel = 0xe8b040, dark = 0x2a2a34, steel = 0x8a93a8;
  const stripes = [0, 1, 2, 3, 4].map((i) => box(0.08, 0.06, 0.02, -0.2 + i * 0.1, -0.15, -0.285, i % 2 ? 0x1a1a1a : 0xffd040));
  return {
    arch: 'treads', machine: true,
    parts: [
      P('body', [0, 0.56, 0], [box(0.6, 0.44, 0.54, 0, 0, 0, yel), box(0.62, 0.06, 0.56, 0, -0.08, 0, dark), ...stripes, box(0.3, 0.18, 0.12, 0, 0.06, 0.32, steel), glowBox(0.06, 0.06, 0.02, 0.08, 0.12, 0.39, 0x9aff6a, 1.6)]),
      P('head', [0, 0.84, -0.02], [box(0.42, 0.24, 0.36, 0, 0.08, 0, sh(yel, 0.92)), box(0.34, 0.14, 0.02, 0, 0.08, -0.19, 0x14141a), ...mirror([glowBox(0.07, 0.07, 0.02, 0.08, 0.08, -0.205, 0x58e0ff, 2)]), box(0.04, 0.14, 0.04, -0.14, 0.26, 0.06, steel), glowBox(0.06, 0.06, 0.06, -0.14, 0.35, 0.06, 0xff6a3a, 1.8)], 'body'),
      P('armL', [-0.36, 0.66, -0.05], [box(0.08, 0.08, 0.32, 0, 0, -0.14, steel), box(0.08, 0.08, 0.06, 0, 0, -0.3, dark), glowBox(0.04, 0.04, 0.1, 0, 0, -0.38, 0x7cf0ff, 2)]),          // welder
      P('armR', [0.36, 0.66, -0.05], [box(0.08, 0.08, 0.32, 0, 0, -0.14, steel), box(0.14, 0.04, 0.06, 0, 0, -0.33, 0xc8ccd2), box(0.04, 0.08, 0.06, 0.05, 0.03, -0.37, 0xc8ccd2)]), // wrench
      ...[-1, 1].map((sx) => P(sx < 0 ? 'treadL' : 'treadR', [sx * 0.28, 0.18, 0], [box(0.16, 0.26, 0.62, 0, 0, 0, dark), box(0.17, 0.06, 0.5, 0, 0.12, 0, 0x5a5a62), ...[-0.24, 0, 0.24].map((z) => box(0.18, 0.12, 0.12, 0, 0, z, 0x3a3a44))])),
    ],
  };
}

// ───────── Sentry: hover security droid ─────────
function sentry(): Model {
  const hull = 0x6a7ae0, dark = 0x3a4aa0;
  return {
    arch: 'hover', machine: true,
    parts: [
      P('body', [0, 0.95, 0], [
        box(0.5, 0.16, 0.5, 0, 0.32, 0, dark), box(0.42, 0.3, 0.42, 0, 0.1, 0, hull), box(0.28, 0.24, 0.28, 0, -0.16, 0, sh(hull, 0.85)), box(0.14, 0.2, 0.14, 0, -0.36, 0, dark),
        box(0.22, 0.18, 0.04, 0, 0.18, -0.23, 0x101820), glowBox(0.12, 0.12, 0.02, 0, 0.18, -0.255, 0xff4a4a, 2.2),
        box(0.06, 0.06, 0.36, 0.16, 0.0, -0.2, 0x22252f), glowBox(0.04, 0.04, 0.02, 0.16, 0.0, -0.39, 0x7cf0ff, 1.6),
        ...mirror([box(0.06, 0.32, 0.22, 0.3, 0.14, 0.04, dark, { r: [0, 0, -0.2] })]),
        glowBox(0.3, 0.03, 0.3, 0, -0.46, 0, 0x7cf0ff, 1.6),
      ]),
    ],
  };
}

// ───────── Trooper: hostile combat droid with a blaster rifle ─────────
function trooper(v: number): Model {
  const plate = v === 1 ? 0x3a3e48 : 0xc8b08a, frame = v === 1 ? 0x1a1c22 : 0x6a5a48, eye = v === 1 ? 0xff3a3a : 0xffb040;
  return {
    arch: 'biped', machine: true,
    parts: [
      P('body', [0, 1.0, 0], [
        box(0.4, 0.5, 0.26, 0, 0.32, 0, plate), box(0.3, 0.2, 0.22, 0, 0.0, 0, frame), box(0.44, 0.12, 0.3, 0, 0.56, 0, sh(plate, 0.9)),
        box(0.3, 0.3, 0.16, 0, 0.32, 0.2, frame), box(0.03, 0.34, 0.03, 0.1, 0.62, 0.24, 0x8a93a8), glowBox(0.04, 0.04, 0.04, 0.1, 0.8, 0.24, eye, 1.4), // backpack + antenna
        glowBox(0.12, 0.04, 0.02, 0, 0.38, -0.14, eye, 1.2), box(0.16, 0.12, 0.02, 0, 0.2, -0.135, frame),
      ]),
      P('head', [0, 1.66, 0], [box(0.28, 0.24, 0.28, 0, 0.1, 0, plate), box(0.24, 0.08, 0.04, 0, 0.12, -0.15, 0x101218), glowBox(0.18, 0.03, 0.02, 0, 0.12, -0.17, eye, 2.2), box(0.08, 0.1, 0.14, 0, 0.24, 0.02, frame)], 'body'),
      P('armL', [-0.27, 1.5, 0], [box(0.1, 0.36, 0.1, 0, -0.18, 0, frame), box(0.12, 0.12, 0.12, 0, -0.02, 0, plate), box(0.09, 0.34, 0.09, 0, -0.5, -0.06, frame, { r: [-0.5, 0, 0] })]),
      P('armR', [0.27, 1.5, 0], [
        box(0.1, 0.36, 0.1, 0, -0.18, 0, frame), box(0.12, 0.12, 0.12, 0, -0.02, 0, plate), box(0.09, 0.3, 0.09, 0, -0.46, -0.1, frame, { r: [-0.6, 0, 0] }),
        box(0.08, 0.1, 0.56, -0.08, -0.56, -0.34, 0x22252f), box(0.05, 0.05, 0.2, -0.08, -0.53, -0.7, 0x3a3e48), glowBox(0.04, 0.04, 0.02, -0.08, -0.53, -0.81, 0xff6a2a, 1.6), // rifle
      ]),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.12, 0.92, 0], [box(0.12, 0.44, 0.12, 0, -0.2, 0, frame), box(0.14, 0.12, 0.14, 0, -0.44, 0, plate), box(0.11, 0.4, 0.11, 0, -0.66, 0.02, frame), box(0.18, 0.06, 0.28, 0, -0.88, -0.04, plate)])),
    ],
  };
}

// ───────── Juggernaut: heavy battle droid with a shield and a cannon ─────────
function juggernaut(): Model {
  const armor = 0x4a4e5a, dark = 0x22252e, hot = 0xc07aff;
  return {
    arch: 'golem', machine: true,
    parts: [
      P('body', [0, 1.45, 0], [
        box(1.2, 1.0, 0.8, 0, 0.1, 0, armor), box(1.3, 0.3, 0.9, 0, 0.58, 0, sh(armor, 1.15)), box(0.9, 0.4, 0.2, 0, -0.2, -0.45, dark),
        ...[-0.25, 0, 0.25].map((x) => glowBox(0.12, 0.05, 0.04, x, -0.15, -0.57, hot, 1.6)),                 // vents
        ...mirror([box(0.44, 0.36, 0.7, 0.75, 0.56, 0, sh(armor, 1.25))]),                                     // pauldrons
        box(0.5, 0.5, 0.3, 0, 0.2, 0.5, dark), ...[-0.12, 0.12].map((x) => glowBox(0.08, 0.3, 0.04, x, 0.2, 0.66, hot, 1.4)), // power pack
      ]),
      P('head', [0, 2.15, -0.1], [box(0.56, 0.38, 0.5, 0, 0.1, 0, dark), box(0.62, 0.12, 0.56, 0, 0.3, 0, armor), glowBox(0.42, 0.06, 0.03, 0, 0.12, -0.27, 0xff3a5a, 2.4)], 'body'),
      P('armL', [-0.82, 1.85, 0], [box(0.36, 0.7, 0.4, 0, -0.35, 0, dark), box(0.12, 1.1, 0.8, -0.12, -0.7, -0.38, armor), box(0.13, 0.9, 0.06, -0.12, -0.7, -0.79, sh(armor, 1.3)), glowBox(0.14, 0.08, 0.5, -0.12, -0.3, -0.5, hot, 1.3)]), // shield
      P('armR', [0.82, 1.85, 0], [box(0.36, 0.7, 0.4, 0, -0.35, 0, dark), box(0.34, 0.34, 0.9, 0, -0.72, -0.3, armor), box(0.18, 0.18, 0.4, 0, -0.72, -0.9, dark), glowBox(0.12, 0.12, 0.04, 0, -0.72, -1.11, hot, 2)]), // cannon
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.42, 0.95, 0], [box(0.42, 0.52, 0.5, 0, -0.24, 0, dark), box(0.48, 0.18, 0.56, 0, -0.04, -0.02, armor), box(0.4, 0.46, 0.46, 0, -0.66, 0, armor), box(0.56, 0.12, 0.7, 0, -0.9, -0.06, dark)])),
    ],
  };
}

// ───────── Sentinel: village security droid ─────────
function sentinel(): Model {
  const white = 0xe8eef4, blue = 0x2a6ae0, dark = 0x2a3040;
  return {
    arch: 'biped', machine: true,
    parts: [
      P('body', [0, 1.08, 0], [
        box(0.5, 0.62, 0.34, 0, 0.32, 0, white), box(0.52, 0.14, 0.36, 0, 0.1, 0, blue), box(0.36, 0.24, 0.26, 0, -0.06, 0, dark),
        ...mirror([glowBox(0.08, 0.08, 0.08, 0.3, 0.6, 0, 0xffd04a, 1.8), box(0.16, 0.16, 0.36, 0.3, 0.5, 0, white)]),   // shoulder beacons
        glowBox(0.18, 0.18, 0.02, 0, 0.36, -0.18, 0x58a8ff, 1.5), box(0.26, 0.26, 0.02, 0, 0.36, -0.175, dark),
      ]),
      P('head', [0, 1.8, 0], [box(0.34, 0.3, 0.32, 0, 0.1, 0, white), box(0.36, 0.08, 0.34, 0, 0.26, 0, blue), box(0.3, 0.1, 0.04, 0, 0.1, -0.17, 0x101820), glowBox(0.26, 0.04, 0.02, 0, 0.1, -0.19, 0x58e0ff, 2.2)], 'body'),
      P('armL', [-0.33, 1.6, 0], [box(0.12, 0.42, 0.12, 0, -0.21, 0, dark), box(0.14, 0.14, 0.14, 0, 0, 0, white), box(0.11, 0.36, 0.11, 0, -0.58, 0, white)]),
      P('armR', [0.33, 1.6, 0], [box(0.12, 0.42, 0.12, 0, -0.21, 0, dark), box(0.14, 0.14, 0.14, 0, 0, 0, white), box(0.11, 0.3, 0.11, 0, -0.54, 0, white), box(0.06, 0.46, 0.06, 0, -0.84, -0.12, dark, { r: [0.4, 0, 0] }), glowBox(0.08, 0.14, 0.08, 0, -1.04, -0.22, 0xffd04a, 2, { r: [0.4, 0, 0] })]), // stun baton
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.14, 0.92, 0], [box(0.14, 0.46, 0.14, 0, -0.22, 0, dark), box(0.16, 0.44, 0.16, 0, -0.66, 0, white), box(0.2, 0.06, 0.3, 0, -0.9, -0.04, blue)])),
    ],
  };
}

// ───────── Glider: flying manta ─────────
const GLIDER_PAL = [
  { top: 0x58a8e0, under: 0xd8ecff, spot: 0xa8f0ff },
  { top: 0xe86a3a, under: 0xffd8b8, spot: 0xffd040 },   // Rubra ember
  { top: 0x5a3a9a, under: 0x2a1a48, spot: 0x5affe0 },   // Umbra bioluminescent
];
function glider(v: number): Model {
  const c = GLIDER_PAL[v] ?? GLIDER_PAL[0];
  const wing = (sx: number) => P(sx < 0 ? 'wingL' : 'wingR', [sx * 0.24, 0.25, 0], [
    box(0.5, 0.06, 0.6, sx * 0.25, 0, 0, c.top), box(0.4, 0.04, 0.4, sx * 0.62, -0.01, 0.06, sh(c.top, 0.9)), box(0.5, 0.03, 0.56, sx * 0.25, -0.04, 0, c.under),
    glowBox(0.08, 0.02, 0.08, sx * 0.3, 0.035, -0.08, c.spot, 1.5), glowBox(0.06, 0.02, 0.06, sx * 0.55, 0.03, 0.1, c.spot, 1.5),
  ]);
  return {
    arch: 'manta', machine: false,
    parts: [
      P('body', [0, 0.25, 0], [box(0.5, 0.16, 0.8, 0, 0, 0, c.top), box(0.44, 0.06, 0.74, 0, -0.09, 0, c.under), box(0.36, 0.12, 0.2, 0, 0.02, -0.46, c.top), ...mirror([glowBox(0.05, 0.05, 0.03, 0.12, 0.05, -0.56, c.spot, 1.8)]), box(0.24, 0.04, 0.06, 0, -0.04, -0.58, c.under)]),
      P('tail', [0, 0.25, 0.4], [box(0.08, 0.05, 0.6, 0, 0, 0.3, c.top), glowBox(0.06, 0.04, 0.08, 0, 0, 0.62, c.spot, 1.5)], 'body'),
      wing(-1), wing(1),
    ],
  };
}

// ───────── Fish: minnow (schooling), glowfin (bioluminescent), snapper (predator) ─────────
const MINNOW_PAL = [
  { back: 0x4a8ac8, side: 0xa8d8f0, belly: 0xf0f8ff, fin: 0x6ab0e0 },   // lake blue
  { back: 0x2ab8a8, side: 0x8af0d8, belly: 0xe8fff8, fin: 0xffb050 },   // Thalassa reef
  { back: 0xc87a30, side: 0xf0b060, belly: 0xfff0d0, fin: 0xff7a40 },   // amber
  { back: 0xe8c040, side: 0xfff0a0, belly: 0xffffff, fin: 0xff60a0 },   // rare golden
];
const GLOWFIN_PAL = [{ body: 0x1a2a5a, glow: 0x5affe8 }, { body: 0x2a1a4a, glow: 0xff7af0 }, { body: 0x1a3a2a, glow: 0xd0ff5a }];
function fishModel(kind: 'minnow' | 'glowfin' | 'snapper', v: number): Model {
  if (kind === 'snapper') {
    const body = v === 1 ? 0x6a5a3a : 0x3a4a5a, belly = v === 1 ? 0xd8c8a0 : 0xa8b8c8;
    return {
      arch: 'fish', machine: false,
      parts: [
        P('body', [0, 0.25, 0], [
          box(0.42, 0.42, 0.8, 0, 0, 0, body), box(0.36, 0.14, 0.7, 0, -0.16, -0.02, belly), box(0.06, 0.2, 0.5, 0, 0.28, 0.02, sh(body, 0.75)), // dorsal ridge
          box(0.4, 0.3, 0.26, 0, -0.02, -0.5, sh(body, 1.1)), box(0.36, 0.1, 0.24, 0, -0.18, -0.52, belly),                                    // head + jaw
          ...mirror([box(0.04, 0.06, 0.04, 0.1, -0.12, -0.63, 0xfff8e0), box(0.04, 0.06, 0.04, 0.05, -0.12, -0.63, 0xfff8e0)]),               // teeth
          ...mirror([glowBox(0.06, 0.06, 0.03, 0.18, 0.06, -0.55, 0xffd040, 1.4)]),                                                          // eyes
        ]),
        P('tail', [0, 0.25, 0.4], [box(0.12, 0.18, 0.2, 0, 0, 0.1, body), box(0.04, 0.4, 0.22, 0, 0, 0.28, sh(body, 0.85))], 'body'),
        P('finL', [-0.22, 0.18, -0.1], [box(0.2, 0.04, 0.18, -0.1, 0, 0, sh(body, 0.85))], 'body'),
        P('finR', [0.22, 0.18, -0.1], [box(0.2, 0.04, 0.18, 0.1, 0, 0, sh(body, 0.85))], 'body'),
      ],
    };
  }
  if (kind === 'glowfin') {
    const c = GLOWFIN_PAL[v] ?? GLOWFIN_PAL[0];
    return {
      arch: 'fish', machine: false,
      parts: [
        P('body', [0, 0.18, 0], [
          box(0.22, 0.3, 0.52, 0, 0, 0, c.body), glowBox(0.24, 0.05, 0.4, 0, -0.04, 0, c.glow, 1.6), // glowing lateral stripe
          ...mirror([glowBox(0.03, 0.04, 0.04, 0.12, 0.06, -0.06, c.glow, 1.8), glowBox(0.03, 0.04, 0.04, 0.12, 0.06, 0.1, c.glow, 1.8)]),
          box(0.04, 0.16, 0.3, 0, 0.2, 0.02, sh(c.body, 1.2)), glowBox(0.03, 0.14, 0.03, 0, 0.36, -0.12, c.glow, 2.0),         // lure
          ...mirror([glowBox(0.05, 0.05, 0.03, 0.09, 0.06, -0.26, c.glow, 2.0)]),
        ]),
        P('tail', [0, 0.18, 0.26], [box(0.04, 0.3, 0.2, 0, 0, 0.1, c.body), glowBox(0.03, 0.06, 0.06, 0, 0.12, 0.2, c.glow, 1.6)], 'body'),
        P('finL', [-0.11, 0.12, -0.05], [box(0.14, 0.03, 0.12, -0.07, 0, 0, sh(c.body, 1.3))], 'body'),
        P('finR', [0.11, 0.12, -0.05], [box(0.14, 0.03, 0.12, 0.07, 0, 0, sh(c.body, 1.3))], 'body'),
      ],
    };
  }
  const c = MINNOW_PAL[v] ?? MINNOW_PAL[0];
  return {
    arch: 'fish', machine: false,
    parts: [
      P('body', [0, 0.15, 0], [
        box(0.16, 0.22, 0.42, 0, 0, 0, c.side), box(0.17, 0.08, 0.38, 0, 0.08, 0.01, c.back), box(0.14, 0.06, 0.34, 0, -0.09, 0, c.belly),
        box(0.12, 0.16, 0.08, 0, 0, -0.24, c.side), ...mirror([box(0.03, 0.04, 0.03, 0.07, 0.03, -0.22, 0x101018)]),
        box(0.03, 0.1, 0.18, 0, 0.16, 0.02, c.fin),
      ]),
      P('tail', [0, 0.15, 0.21], [box(0.04, 0.08, 0.1, 0, 0, 0.05, c.side), box(0.03, 0.22, 0.12, 0, 0, 0.14, c.fin)], 'body'),
      P('finL', [-0.08, 0.1, -0.05], [box(0.1, 0.02, 0.08, -0.05, 0, 0, c.fin)], 'body'),
      P('finR', [0.08, 0.1, -0.05], [box(0.1, 0.02, 0.08, 0.05, 0, 0, c.fin)], 'body'),
    ],
  };
}

// ───────── Hopper: long-eared bounding critter ─────────
const HOPPER_PAL = [{ fur: 0xb89a78, light: 0xf0e4d0, ear: 0xe8a8a0 }, { fur: 0xf0f4f8, light: 0xffffff, ear: 0xf0c8d0 }, { fur: 0x6a8ad8, light: 0xd0e0ff, ear: 0x9ae8ff }];
function hopper(v: number): Model {
  const c = HOPPER_PAL[v] ?? HOPPER_PAL[0];
  return {
    arch: 'hopper', machine: false,
    parts: [
      P('body', [0, 0.32, 0.02], [box(0.34, 0.3, 0.44, 0, 0, 0.02, c.fur), box(0.28, 0.16, 0.36, 0, -0.1, 0, c.light), box(0.16, 0.16, 0.12, 0, 0.04, 0.26, c.light)]),
      P('head', [0, 0.5, -0.2], [
        box(0.28, 0.26, 0.26, 0, 0.02, -0.06, c.fur), box(0.14, 0.1, 0.08, 0, -0.04, -0.2, c.light), box(0.05, 0.04, 0.02, 0, -0.01, -0.245, 0xd86a7a),
        ...mirror([box(0.06, 0.07, 0.02, 0.09, 0.06, -0.19, 0x141418)]),
      ], 'body'),
      P('earL', [-0.07, 0.66, -0.24], [box(0.07, 0.3, 0.04, 0, 0.15, 0, c.fur), box(0.04, 0.24, 0.02, 0, 0.15, -0.025, c.ear)], 'head'),
      P('earR', [0.07, 0.66, -0.24], [box(0.07, 0.3, 0.04, 0, 0.15, 0, c.fur), box(0.04, 0.24, 0.02, 0, 0.15, -0.025, c.ear)], 'head'),
      P('legBL', [-0.12, 0.2, 0.14], [box(0.1, 0.2, 0.26, 0, -0.1, 0.02, c.fur)]),
      P('legBR', [0.12, 0.2, 0.14], [box(0.1, 0.2, 0.26, 0, -0.1, 0.02, c.fur)]),
      P('legFL', [-0.09, 0.18, -0.14], [box(0.07, 0.18, 0.07, 0, -0.09, 0, c.light)]),
      P('legFR', [0.09, 0.18, -0.14], [box(0.07, 0.18, 0.07, 0, -0.09, 0, c.light)]),
    ],
  };
}

// ───────── Shellback: slow mossy-shelled grazer ─────────
function shellback(v: number): Model {
  const shell = v === 1 ? 0x2a8a8a : 0x5a6a3a, moss = v === 1 ? 0x5af0c8 : 0x7ab040, skin = v === 1 ? 0x8ab8b0 : 0x9a8a6a;
  const leg = (x: number, z: number, n: string) => P(n, [x, 0.32, z], [box(0.24, 0.32, 0.24, 0, -0.16, 0, skin), box(0.28, 0.06, 0.28, 0, -0.3, 0, sh(skin, 0.7))]);
  return {
    arch: 'quad', machine: false,
    parts: [
      P('body', [0, 0.5, 0], [
        box(1.0, 0.4, 1.1, 0, 0.06, 0, shell), box(0.8, 0.2, 0.9, 0, 0.32, 0, sh(shell, 1.1)), box(0.5, 0.12, 0.6, 0, 0.46, 0, sh(shell, 1.2)),
        ...[[-0.25, -0.2], [0.2, 0.15], [0.05, -0.3], [-0.1, 0.3]].map(([x, z]) => box(0.18, 0.08, 0.18, x, 0.5, z, moss)),
        box(0.96, 0.1, 1.06, 0, -0.16, 0, sh(skin, 0.9)),
        ...(v === 1 ? [glowBox(0.1, 0.06, 0.1, 0.25, 0.42, -0.2, moss, 1.6), glowBox(0.1, 0.06, 0.1, -0.2, 0.42, 0.25, moss, 1.6)] : []),
      ]),
      P('head', [0, 0.5, -0.58], [
        box(0.34, 0.28, 0.36, 0, 0, -0.14, skin), box(0.3, 0.08, 0.2, 0, -0.12, -0.24, sh(skin, 0.85)),
        ...mirror([box(0.06, 0.06, 0.03, 0.12, 0.06, -0.3, 0x141418)]),
      ], 'body'),
      P('tail', [0, 0.4, 0.58], [box(0.12, 0.1, 0.18, 0, 0, 0.08, skin)]),
      leg(-0.36, -0.36, 'legFL'), leg(0.36, -0.36, 'legFR'), leg(-0.36, 0.36, 'legBL'), leg(0.36, 0.36, 'legBR'),
    ],
  };
}

// ───────── Mender: hovering medical droid ─────────
function medic(): Model {
  const white = 0xf0f4f8, red = 0xe84a5a, grey = 0xa8b0bc;
  return {
    arch: 'hover', machine: true,
    parts: [
      P('body', [0, 1.0, 0], [
        box(0.46, 0.46, 0.46, 0, 0, 0, white), box(0.5, 0.36, 0.36, 0, 0, 0, sh(white, 0.95)), box(0.36, 0.36, 0.5, 0, 0, 0, sh(white, 0.97)),
        ...mirror([box(0.02, 0.24, 0.08, 0.26, 0, 0, red), box(0.02, 0.08, 0.24, 0.26, 0, 0, red)]),             // red crosses
        box(0.2, 0.14, 0.04, 0, 0.08, -0.25, 0x101820), glowBox(0.1, 0.06, 0.02, 0, 0.08, -0.275, 0x9aff6a, 2),
        box(0.18, 0.08, 0.18, 0, 0.26, 0, grey), glowBox(0.12, 0.04, 0.12, 0, 0.32, 0, 0x9aff6a, 1.4),
        glowBox(0.22, 0.04, 0.22, 0, -0.27, 0, 0x7cf0ff, 1.6),
      ]),
      P('armL', [-0.28, 0.95, -0.05], [box(0.04, 0.04, 0.26, 0, 0, -0.13, grey), box(0.06, 0.06, 0.06, 0, 0, -0.27, red)]),
      P('armR', [0.28, 0.95, -0.05], [box(0.04, 0.04, 0.26, 0, 0, -0.13, grey), box(0.03, 0.03, 0.1, 0, 0, -0.3, 0xffffff), glowBox(0.02, 0.02, 0.04, 0, 0, -0.37, 0x9aff6a, 2)]), // injector
    ],
  };
}

// ───────── Porter: stompy worker droid with a cargo basket ─────────
function porter(): Model {
  const orange = 0xd88a3a, dark = 0x3a3a44, steel = 0x8a93a8;
  return {
    arch: 'biped', machine: true,
    parts: [
      P('body', [0, 0.82, 0], [
        box(0.7, 0.56, 0.5, 0, 0.12, 0, orange), box(0.72, 0.08, 0.52, 0, -0.16, 0, dark), box(0.5, 0.06, 0.02, 0, 0.2, -0.26, 0xffd040),
        box(0.56, 0.3, 0.36, 0, 0.42, 0.3, 0x8a6a42), box(0.5, 0.06, 0.3, 0, 0.58, 0.3, 0xd8c050), // basket with wheat
      ]),
      P('head', [0, 1.24, -0.05], [box(0.3, 0.2, 0.26, 0, 0.08, 0, sh(orange, 0.9)), box(0.22, 0.08, 0.02, 0, 0.08, -0.14, 0x101218), glowBox(0.16, 0.03, 0.02, 0, 0.08, -0.155, 0x9aff6a, 2), box(0.03, 0.2, 0.03, 0.1, 0.26, 0, steel)], 'body'),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'armL' : 'armR', [sx * 0.44, 1.02, -0.02], [box(0.16, 0.16, 0.16, 0, 0, 0, dark), box(0.12, 0.42, 0.12, 0, -0.26, 0, steel), box(0.2, 0.14, 0.2, 0, -0.52, -0.02, dark)])),
      ...[-1, 1].map((sx) => P(sx < 0 ? 'legL' : 'legR', [sx * 0.2, 0.5, 0], [box(0.16, 0.3, 0.16, 0, -0.12, 0, steel), box(0.26, 0.2, 0.32, 0, -0.38, -0.02, dark)])),
    ],
  };
}

export function buildModel(kind: CreatureKind, variant: number): Model {
  switch (kind) {
    case 'grazer': return grazer(variant);
    case 'vulpin': return vulpin(variant);
    case 'scuttler': return scuttler(variant);
    case 'stalker': return stalker(variant);
    case 'brute': return brute(variant);
    case 'warden': return warden();
    case 'drone': return drone(variant);
    case 'rollo': return rollo();
    case 'tinker': return tinker();
    case 'sentry': return sentry();
    case 'trooper': return trooper(variant);
    case 'juggernaut': return juggernaut();
    case 'sentinel': return sentinel();
    case 'glider': return glider(variant);
    case 'medic': return medic();
    case 'porter': return porter();
    case 'minnow': case 'glowfin': case 'snapper': return fishModel(kind, variant);
    case 'hopper': return hopper(variant);
    case 'shellback': return shellback(variant);
  }
}
