import { BLOCKS, FACE_LAYER, ITEMS, PLANETS, TEXTURES, type TextureName } from '@galactic/shared';
import { ABILITIES, CREATURE_SPEC, DROID_KINDS, MACHINE_KINDS, MISSIONS, OP_INFO, SPAWN_TABLE, AQUATIC_TABLE, SUIT_LIST, type CreatureKind } from '@galactic/game-core';

/**
 * The Galactic Codex: every page of the in-game encyclopedia and beginner guide.
 * Rules for writing pages: describe only what exists in the game today (most stats are read straight from the
 * game data below, so they stay correct when the game changes). Anything not built yet is marked `planned`.
 * Text may use [[Term]] to link a glossary term (shown as a tooltip).
 */

export type CatId =
  | 'start' | 'story' | 'objectives' | 'planets' | 'creatures' | 'droids' | 'factions' | 'weapons' | 'vehicles'
  | 'blocks' | 'technology' | 'biomes' | 'survival' | 'glossary';

export type Status = 'live' | 'partial' | 'planned';

export type Block =
  | { h: string }
  | { p: string }
  | { list: string[] }
  | { steps: string[] }
  | { tip: string }
  | { warn: string }
  | { keys: [string, string][] }
  | { diagram: 'starmap' | 'techtree' | 'daynight' | 'controls' | 'loop' };

export interface Art { img?: string; item?: string; texture?: TextureName; planet?: string; glyph?: string; hue?: number }

export interface Entry {
  id: string;
  cat: CatId;
  title: string;
  subtitle?: string;
  summary: string;
  art?: Art;
  status?: Status;
  stats?: [string, string][];
  body: Block[];
  tags?: string[];
}

export interface Category { id: CatId; title: string; blurb: string; art: Art; hue: number }

export const CATEGORIES: Category[] = [
  { id: 'start', title: 'Start Here', blurb: 'An 11-step guide for your first hours in the galaxy.', art: { glyph: '✦' }, hue: 190 },
  { id: 'story', title: 'Story & Lore', blurb: 'The worlds, the ruins, the machines and your place among them.', art: { img: '/codex/planet-umbra.webp' }, hue: 275 },
  { id: 'objectives', title: 'Objectives', blurb: 'What to do: the main path and everything optional.', art: { glyph: '◎' }, hue: 160 },
  { id: 'planets', title: 'Planets', blurb: 'Worlds, environments, resources and hazards.', art: { img: '/codex/planet-verdania.webp' }, hue: 200 },
  { id: 'creatures', title: 'Creatures', blurb: 'Wildlife and hunters: behaviour, habitat, drops.', art: { img: '/codex/grazer.webp' }, hue: 120 },
  { id: 'droids', title: 'Droids', blurb: 'Companions you build and machines that hunt you.', art: { img: '/codex/rollo.webp' }, hue: 185 },
  { id: 'factions', title: 'Factions', blurb: 'Who you will meet out there.', art: { item: 'banner' }, hue: 345 },
  { id: 'weapons', title: 'Weapons', blurb: 'Blades, sabers, bows and energy guns.', art: { item: 'photon_saber' }, hue: 210 },
  { id: 'vehicles', title: 'Vehicles', blurb: 'Your starship and how to fly it.', art: { item: 'starship' }, hue: 230 },
  { id: 'blocks', title: 'Blocks & Materials', blurb: 'What the worlds are made of — and what you can build with.', art: { texture: 'tech_panel' }, hue: 30 },
  { id: 'technology', title: 'Technology', blurb: 'Stations, exosuits, abilities and machines.', art: { item: 'energy_cell' }, hue: 260 },
  { id: 'biomes', title: 'Biomes', blurb: 'Forests, deserts, ice, oceans, lava and alien glow.', art: { img: '/codex/planet-pyra.webp' }, hue: 15 },
  { id: 'survival', title: 'Survival', blurb: 'Health, food, shields, energy, hazards and tips.', art: { item: 'bread' }, hue: 0 },
  { id: 'glossary', title: 'Glossary', blurb: 'Every term explained in one line.', art: { glyph: 'Aa' }, hue: 50 },
];

// ───────────────────────── glossary ─────────────────────────
export const GLOSSARY: Record<string, string> = {
  'Explorer Rank': 'Your level. Earn XP by defeating enemies and finishing missions and Operations; each rank gives an ability point.',
  'XP': 'Experience points that raise your Explorer Rank.',
  'Credits': 'Money. Earned from missions, Operations and selling; spent at Quartermaster Vex and on suits and upgrades.',
  'Exosuit': 'The armoured suit you wear. It gives you shields, energy and three special abilities.',
  'Suit Bay': 'Menu (key G) where you change suit, colours and helmet, spend ability points and upgrade weapons.',
  'Shields': 'Blue bar. Absorbs damage before your health; recharges after 3 seconds out of combat.',
  'Energy': 'Purple bar. Spent by exosuit abilities; refills over time.',
  'Stamina': 'Spent while sprinting; refills when you walk or stand.',
  'Food': 'Hunger bar. Health only regenerates while you are well fed.',
  'Fabricator': 'Advanced crafting station: smelts iron and builds energy weapons, droids and the starship.',
  'Crafting Table': 'A 3×3 crafting grid made from 4 planks. Needed for tools, swords, the bow and bread.',
  'Recipe book': 'List of every recipe in the inventory; tap Fill to lay out a recipe automatically.',
  'Star Crystal': 'Glowing blue crystal mined deep underground. Used for advanced gear and the starship.',
  'Energy Cell': 'Battery that powers energy guns and starship jumps.',
  'Operation': 'An optional combat or exploration job from Quartermaster Vex: assault, rescue, survival, defence, survey or a Warden hunt.',
  'Quartermaster Vex': 'The supply officer at the outpost near your landing site. Gives missions, trade and Operations.',
  'Outpost': 'The supply camp near where you land, run by Quartermaster Vex.',
  'Helios Station': 'Orbital trading station between the worlds. Reached by starship.',
  'Crystal Warden': 'A huge crystalline guardian — the game’s boss creature.',
  'Companion': 'A tamed animal or a droid you built. It follows you, can be told to stay, and is never destroyed.',
  'Taming': 'Feeding a wild vulpin meat or a grazer wheat to win it over as a companion.',
  'Creative mode': 'Unlimited blocks, flying, no damage. Switch any time in single-player from the pause menu.',
  'Survival mode': 'The normal game: gather, craft, eat and stay alive.',
  'Day/night cycle': 'A full day lasts 10 minutes. Hostile creatures come out at night.',
  'Ability point': 'Earned each Explorer Rank; spent in the Suit Bay to rank up abilities.',
  'Loot chest': 'Found inside structures; break it to collect the loot.',
  'Offhand': 'Your left hand (key F to swap). Hold a torch there while using a weapon.',
  'Shader pack': 'Graphics effects level: Off, Lite, Fancy, Ultra, Cinematic or Ultra Pro Max.',
  'Squad': 'Players in the same multiplayer room taking on an Operation together.',
  'Biome': 'A kind of landscape (forest, desert, snowfield, ocean…) with its own blocks and creatures.',
  'Voxel': 'A cube-shaped block — the worlds are made of them, so everything can be mined and built.',
};

// ───────────────────────── helpers ─────────────────────────
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const itemName = (id: string) => ITEMS[id]?.name ?? id.replace(/_/g, ' ');
const planetsWith = (kind: CreatureKind) =>
  Object.entries({ ...SPAWN_TABLE }).filter(([, t]) => [...t.day, ...t.night].some(([k]) => k === kind)).map(([p]) => PLANETS[p as keyof typeof PLANETS]?.name ?? cap(p))
    .concat(Object.entries(AQUATIC_TABLE).filter(([, t]) => [...t.day, ...t.night].some(([k]) => k === kind)).map(([p]) => `${PLANETS[p as keyof typeof PLANETS]?.name ?? cap(p)} (water)`));

// ───────────────────────── beginner guide ─────────────────────────
const GUIDE: Omit<Entry, 'cat'>[] = [
  {
    id: 'g1', title: '1 · Welcome to the galaxy', art: { glyph: '✦' }, summary: 'What this game is and what you can do.',
    body: [
      { p: 'GALACTIC UNIVERSE is a sandbox among the stars. Every world is made of [[Voxel]] blocks: you can dig into anything, build anything, and travel between planets in a ship you build yourself.' },
      { p: 'You land as an explorer near a small frontier [[Outpost]]. From there it is up to you: survive the nights, gather resources, craft better gear, help [[Quartermaster Vex]], tame creatures, build droids, and eventually fly to other worlds.' },
      { diagram: 'loop' },
      { tip: 'There is no wrong way to play. The main missions give you a path, but you can ignore them and just explore or build.' },
    ],
  },
  {
    id: 'g2', title: '2 · Understanding your character', art: { img: '/codex/trooper.webp' }, summary: 'Health, food, stamina, shields, energy and your exosuit.',
    body: [
      { p: 'You wear an [[Exosuit]]. It gives you two extra bars on top of health, food and stamina:' },
      { list: ['Health (red) — reach zero and you respawn.', '[[Food]] (orange) — eat to keep it up; health only heals while you are fed.', '[[Stamina]] (blue) — used by sprinting.', '[[Shields]] (light blue) — soak up damage first and recharge after 3 seconds out of combat.', '[[Energy]] (purple) — powers your three suit abilities.'] },
      { p: 'You also gain XP and an [[Explorer Rank]]. Every rank gives an [[Ability point]] to spend in the [[Suit Bay]] (key G).' },
    ],
  },
  {
    id: 'g3', title: '3 · Learning the controls', art: { glyph: '⌨' }, summary: 'Keyboard, mouse, touch and controller.',
    body: [
      { diagram: 'controls' },
      { keys: [['W A S D', 'Move'], ['Mouse', 'Look'], ['Left click', 'Mine / attack (hold)'], ['Right click', 'Place / use / eat'], ['Space', 'Jump · double jump'], ['Shift', 'Sprint'], ['E', 'Inventory & crafting'], ['1–9', 'Hotbar'], ['F', 'Swap hands'], ['V', 'Camera view'], ['Z X R', 'Suit abilities'], ['G', 'Suit Bay'], ['Esc', 'Pause']] },
      { p: 'On iPad or phone: left stick to move, drag the right side to look, ⛏ to mine, ▣ to place. Controllers work too: RT attacks, LT uses, A jumps.' },
      { tip: 'The full list is under How to play in the menu.' },
    ],
  },
  {
    id: 'g4', title: '4 · Exploring your first planet', art: { img: '/codex/planet-verdania.webp' }, summary: 'Verdania, the outpost and what to look for.',
    body: [
      { p: 'New worlds usually start on Verdania: forests, beaches and calm seas. The [[Outpost]] with [[Quartermaster Vex]] is close to where you land.' },
      { list: ['Look at the minimap (top right) — red dots are hostiles, green are your companions.', 'The compass at the top shows your heading.', 'Cabins, villages, watchtowers, ruins and dungeons hide [[Loot chest]]s.', 'Day lasts 10 minutes. When the sky turns orange, think about shelter.'] },
    ],
  },
  {
    id: 'g5', title: '5 · Collecting resources', art: { texture: 'log_side' }, summary: 'Wood first, then stone, coal and iron.',
    body: [
      { steps: ['Hold mine on a tree trunk to collect logs.', 'Break tall grass for plant fiber and leaves for the odd apple.', 'Dig down to find stone, coal ore (black specks) and iron ore (orange specks).', 'Deeper still: glowing [[Star Crystal]] ore.'] },
      { tip: 'A pickaxe mines much faster than your hands. Better pickaxes (stone → iron → Crystal Drill) mine faster again.' },
    ],
  },
  {
    id: 'g6', title: '6 · Crafting your first equipment', art: { item: 'stone_pick' }, summary: 'Planks → Crafting Table → tools → Fabricator.',
    body: [
      { steps: ['Open your inventory (E) and turn logs into planks.', 'Make a [[Crafting Table]] from 4 planks and place it.', 'Use the table for sticks, a stone pickaxe and a sword.', 'Build a [[Fabricator]] (cobblestone, planks and coal around a table) for iron, energy weapons and droids.'] },
      { p: 'Not sure of a recipe? Open the [[Recipe book]] in the inventory and press Fill.' },
      { diagram: 'techtree' },
    ],
  },
  {
    id: 'g7', title: '7 · Building your first shelter', art: { texture: 'planks' }, summary: 'Four walls, a roof and some light.',
    body: [
      { steps: ['Pick a spot and place planks or cobblestone in a small square, 3 blocks high.', 'Leave a gap for a door and add a roof.', 'Place torches (coal on a stick) or Star Lamps inside — light keeps the dark at bay.', 'Put your Crafting Table, Fabricator and a chest inside.'] },
      { tip: 'Glass, framed windows, tech panels, light strips and faction banners make great-looking bases.' },
    ],
  },
  {
    id: 'g8', title: '8 · Understanding enemies and creatures', art: { img: '/codex/scuttler.webp' }, summary: 'Who is friendly, who is not, and who comes out at night.',
    body: [
      { p: 'Most animals are peaceful: grazers graze in herds, vulpins and hoppers are shy, gliders drift overhead, fish school in the water. Hostiles hunt you — especially at night.' },
      { list: ['Scuttlers and stalkers hunt in the dark.', 'Brutes flash before they charge — dodge, then hit them while stunned.', 'Combat droids keep their distance and shoot; juggernauts block hits from the front.', 'Village sentinels protect villages and only fight you if you attack them.'] },
      { tip: 'Feed a vulpin meat or a grazer wheat to tame it as a [[Companion]].' },
    ],
  },
  {
    id: 'g9', title: '9 · Using weapons and combat', art: { item: 'blaster' }, summary: 'Melee, ranged, energy weapons and suit abilities.',
    body: [
      { p: 'Swords, the katana and photon sabers hit up close. The bow, kunai and energy guns hit from range — energy guns use [[Energy Cell]]s as ammo.' },
      { list: ['Strike first, then step back: most hunters pause after an attack.', 'Use your abilities: Phase Dash to dodge, Seismic Slam for crowds, Pulse Wave to push enemies away.', '[[Shields]] recharge if you break off for 3 seconds.', 'Weapons can be upgraded in the [[Suit Bay]].'] },
    ],
  },
  {
    id: 'g10', title: '10 · Discovering new planets', art: { item: 'starship' }, summary: 'Build the starship and travel.',
    body: [
      { p: 'Quartermaster Vex’s mission “Wings of Metal” ends with a starship. You can also build one at a Fabricator (16 metal plates, 8 energy cells, 4 glass, 4 star crystals).' },
      { steps: ['Place the starship and look at it, then use/place to board.', 'Steer by looking; climb above the clouds to reach orbit.', 'Pick a destination on the star map — each jump uses energy cells.', 'Land and press use/place to step out.'] },
      { diagram: 'starmap' },
    ],
  },
  {
    id: 'g11', title: '11 · Progressing through the game', art: { glyph: '⬆' }, summary: 'Ranks, suits, upgrades, Operations and multiplayer.',
    body: [
      { list: ['Finish Vex’s six missions — they lead you from wood to the stars.', 'Take on [[Operation]]s for big rewards and rare materials.', 'Rank up, spend ability points and unlock the Nightveil, Bulwark and Aegis suits.', 'Upgrade your favourite weapons.', 'Play with friends: Multiplayer rooms, squads, trading and chat.'] },
      { tip: 'Congratulations — you know everything you need. Head out and explore!' },
    ],
  },
];

// ───────────────────────── story ─────────────────────────
const STORY: Omit<Entry, 'cat'>[] = [
  {
    id: 's-origins', title: 'Origins of the system', art: { glyph: '☉' }, summary: 'A single sun, six worlds and one station.', status: 'partial',
    body: [
      { p: 'Every world you can visit circles the same sun, at different distances: blazing Pyra closest in, then green Verdania, Helios Station in orbit, rust-red Rubra, frozen Glacius, the violet moon Umbra and distant ocean-covered Thalassa.' },
      { diagram: 'starmap' },
      { p: 'How the system first formed — and whether other suns lie beyond it — is not yet known to any explorer.' },
      { warn: 'Planned: the deep history of the galaxy will be told in future story updates. Nothing here is final.' },
    ],
  },
  {
    id: 's-worlds', title: 'The worlds and their skies', art: { img: '/codex/planet-glacius.webp' }, summary: 'Each world has its own neighbours in the sky.',
    body: [
      { p: 'Look up at night and each world shows its own neighbours: a ringed amber giant over Verdania, a blue world over Rubra, a huge gold ringed giant above Glacius, a teal ringed planet over Umbra, a grey cratered moon over Pyra and a ringed sand-gold giant over Thalassa — plus a small second moon and a glowing nebula band.' },
      { p: 'The worlds differ in gravity too: you jump higher on Umbra (0.6×) and Rubra (0.8×) and feel heavier on Pyra (1.1×).' },
    ],
  },
  {
    id: 's-ancients', title: 'The ancient builders', art: { texture: 'cobble' }, summary: 'Ruins, pyramids, shrines and buried dungeons.', status: 'partial',
    body: [
      { p: 'Long before the first explorers arrived, someone built on these worlds. Crumbling ruins stand on every planet; pyramids rise from Rubra’s deserts; shrines glow on Umbra and Pyra; dungeons lie buried under stone cairns with a torch on top.' },
      { p: 'Their builders are gone. What remains are their structures — and the treasures in their [[Loot chest]]s.' },
      { p: 'The [[Crystal Warden]], a crystalline guardian that wakes near the outpost, may be one of the things they left behind. Whether it was built or grew from the crystal itself, nobody knows.' },
      { warn: 'Planned: who the ancient builders were is an open mystery for future story chapters.' },
    ],
  },
  {
    id: 's-tech', title: 'A history of technology', art: { item: 'energy_cell' }, summary: 'From stone picks to star drives.',
    body: [
      { p: 'Explorers rebuild technology the same way every time: wood and stone tools, then iron smelted in a [[Fabricator]], then gear powered by [[Star Crystal]]s and [[Energy Cell]]s — photon sabers, energy rifles, droids and finally starships.' },
      { p: 'Exosuits are the explorer’s most important technology: four suit designs (Striker, Nightveil, Bulwark and Aegis) and seven abilities, from Phase Dash to Restore Field.' },
    ],
  },
  {
    id: 's-conflict', title: 'Conflict: the rogue machines', art: { img: '/codex/juggernaut.webp' }, summary: 'Combat droids, juggernauts and gunship drones.', status: 'partial',
    body: [
      { p: 'The most dangerous thing on these worlds is not the wildlife. Rogue combat droids patrol in squads, heavy juggernauts guard pyramids, drones strafe from the night sky, and crashed ships are crawling with troopers.' },
      { p: 'They garrison fortified outposts, hold scientists captive in research labs and attack reactor cores — which is why Quartermaster Vex offers [[Operation]]s to push them back.' },
      { p: 'Where they came from, and who (if anyone) still commands them, is not known.' },
      { warn: 'Planned: the origin of the rogue machines and a full war story are future content.' },
    ],
  },
  {
    id: 's-threat', title: 'The forces of the night', art: { img: '/codex/stalker.webp' }, summary: 'What wakes when the sun goes down.',
    body: [
      { p: 'When night falls, the worlds change. Stalkers and scuttlers hunt in packs, brutes charge anything that moves, and gunship drones fill the sky. Even the fish change: glowfin rise to the shallows and snappers hunt swimmers.' },
      { p: 'And somewhere near the outpost, the [[Crystal Warden]] stirs.' },
    ],
  },
  {
    id: 's-role', title: 'Your role', art: { glyph: '✪' }, summary: 'An explorer at the edge of the known worlds.',
    body: [
      { p: 'You are an explorer in an [[Exosuit]], newly landed near a struggling frontier outpost. [[Quartermaster Vex]] needs help to keep it running — and someone brave enough to find out what is happening on these worlds.' },
      { p: 'Survive, build, fight back the machines, tame the wildlife, and earn a starship to reach every world in the system.' },
    ],
  },
  {
    id: 's-main', title: 'The main storyline', art: { glyph: '☰' }, summary: `Vex’s ${MISSIONS.length} missions, from first steps to the stars.`,
    body: [
      { steps: MISSIONS.map((m) => `${m.title} — ${m.brief}`) },
      { p: 'After that, the galaxy is yours: Operations, ranks, suits, other planets and Helios Station.' },
      { warn: 'Planned: more story chapters (the ancient builders, the source of the rogue machines, journeys beyond this sun) will be added in future updates and marked here when they arrive.' },
    ],
  },
];

// ───────────────────────── objectives ─────────────────────────
const OBJECTIVES: Omit<Entry, 'cat'>[] = [
  { id: 'o-main', title: 'Main objectives', art: { glyph: '★' }, summary: 'The story path: Vex’s missions, from wood to starship.', body: [
    { p: 'Main objectives are the missions from [[Quartermaster Vex]]. They teach you the game step by step and end with your own starship:' },
    { steps: MISSIONS.map((m) => `${m.title}: ${m.objectives.map((o) => o.label).join(' · ')}`) },
    { tip: 'Main objectives are the backbone of the game. Everything below is optional — do it in any order, or not at all.' },
  ] },
  { id: 'o-explore', title: 'Exploration & discovery', art: { img: '/codex/planet-thalassa.webp' }, summary: 'Structures, biomes, caves and other planets.', body: [
    { list: ['Find cabins, villages, watchtowers, ruins, wells, pyramids, crashed ships, shrines, igloos and buried dungeons.', 'Explore caves and ravines underground.', 'Visit all six planets and Helios Station.', 'Use the minimap and compass to find your way.'] },
  ] },
  { id: 'o-survive', title: 'Survival & resources', art: { item: 'cooked_meat' }, summary: 'Stay fed, stay safe, gather everything.', body: [
    { list: ['Keep your food up — farm wheat, cook meat and fish.', 'Gather wood, stone, coal, iron, star crystals and plant fiber.', 'Light your base and survive the nights.'] },
  ] },
  { id: 'o-craft', title: 'Crafting & building', art: { texture: 'workbench_top' }, summary: 'From a Crafting Table to a starship.', body: [
    { p: 'Crafting unlocks everything: tools, weapons, food, droids, decoration blocks and the starship. Building is entirely up to you — from a simple hut to a sci-fi fortress.' },
    { diagram: 'techtree' },
  ] },
  { id: 'o-combat', title: 'Combat & Operations', art: { glyph: '⚔' }, summary: 'Optional fights for big rewards.', body: [
    { p: 'Operations are optional jobs from Vex:' },
    { list: Object.values(OP_INFO).map((o) => `${o.icon} ${o.name} — ${o.brief}`) },
  ] },
  { id: 'o-creatures', title: 'Creatures & companions', art: { img: '/codex/vulpin.webp' }, summary: 'Taming pets and building droids.', status: 'partial', body: [
    { list: ['Tame a vulpin with meat or a grazer with wheat.', 'Build droids at the Fabricator: Rollo (scout), Tinker (repair), Sentry (guard), Mender (healer) and Porter (farmer).', 'Read about every species in this Codex.'] },
    { warn: 'Planned: a creature collection log that records every species you have met.' },
  ] },
  { id: 'o-progress', title: 'Technology progression', art: { item: 'crystal_drill' }, summary: 'Ranks, suits, abilities and upgrades.', body: [
    { list: ['Tools: hands → stone → iron → Crystal Drill.', 'Weapons: wooden sword → iron → energy blade → photon sabers and energy guns.', 'Suits: Striker → unlock Nightveil, Bulwark and Aegis.', 'Abilities: spend ability points to rank them up.', 'Weapon upgrades in the Suit Bay.'] },
  ] },
  { id: 'o-mp', title: 'Multiplayer cooperation', art: { glyph: '👥' }, summary: 'Play together in shared rooms.', body: [
    { list: ['Join or create a room from the Multiplayer menu.', 'Build together — the world is shared.', 'Take on Operations as a [[Squad]].', 'Chat (T) and trade (Y) with other players.', 'Accounts save your progression and friends list.'] },
  ] },
  { id: 'o-optional', title: 'Optional challenges', art: { glyph: '🏆' }, summary: 'Extra goals for the brave.', status: 'partial', body: [
    { list: ['Defeat the Crystal Warden.', 'Clear an enemy citadel or research lab.', 'Tame one of every pet and build every droid.', 'Find a rare golden grazer or golden minnow (3% of spawns).', 'Reach the highest Explorer Rank you can.'] },
    { warn: 'Planned: an achievements system that records these challenges.' },
  ] },
];

// ───────────────────────── planets & biomes ─────────────────────────
const PLANET_TEXT: Record<string, { env: string; resources: string; hazards: string; structures: string }> = {
  verdania: { env: 'Temperate forests, grassy hills, sandy beaches and calm seas with rain showers.', resources: 'Wood, stone, coal, iron, star crystals deep down, wheat, apples, fish.', hazards: 'Night hunters (scuttlers, stalkers, drones, brutes) and combat droid patrols.', structures: 'Cabins, villages (with sentinels), watchtowers, ruins, wells, dungeons.' },
  rubra: { env: 'Rust-red desert with towering mesas and lava deep in ravines.', resources: 'Plenty of iron ore, red rock, red sand.', hazards: 'Scuttlers by day and night, combat droids, juggernauts, lava. Low gravity (0.8×).', structures: 'Pyramids (guarded by a juggernaut), crashed ships (troopers), ruins, dungeons.' },
  glacius: { env: 'Snowfields and frozen seas under a pale sky; it snows here.', resources: 'Snow, ice, stone and ores.', hazards: 'Cold, slippery ice, night hunters.', structures: 'Igloos, watchtowers, ruins, cabins, dungeons.' },
  umbra: { env: 'A violet moon of glowcap forests and spore-lit moss.', resources: 'Alien moss, basalt, glowcaps.', hazards: 'Scuttlers, stalkers and drones. Very low gravity (0.6×).', structures: 'Shrines, crashed ships, ruins, dungeons.' },
  pyra: { env: 'Black basalt ridges around seas of glowing lava.', resources: 'Basalt and the ores beneath it.', hazards: 'Lava seas that burn, tough spawns (troopers, juggernauts, brutes). Heavier gravity (1.1×).', structures: 'Crashed ships, ruins, shrines, many dungeons.' },
  thalassa: { env: 'A turquoise ocean planet with sandy, grassy islands.', resources: 'Sand, fish, wood on the islands.', hazards: 'Deep water and snappers.', structures: 'Cabins, villages, towers, wells, ruins.' },
  helios: { env: 'An orbital trading station between the worlds.', resources: 'Trade.', hazards: 'None — it is a safe haven.', structures: 'The station itself.' },
};

function planetEntries(): Omit<Entry, 'cat'>[] {
  return Object.values(PLANETS).map((p) => {
    const t = PLANET_TEXT[p.id];
    const life = [...new Set([...(SPAWN_TABLE[p.id]?.day ?? []), ...(SPAWN_TABLE[p.id]?.night ?? []), ...(AQUATIC_TABLE[p.id]?.day ?? []), ...(AQUATIC_TABLE[p.id]?.night ?? [])].map(([k]) => cap(k)))];
    return {
      id: `p-${p.id}`, title: p.name, subtitle: p.kind === 'station' ? 'Station' : 'Planet', summary: p.description,
      art: p.id === 'helios' ? { planet: 'helios', hue: 45 } : { img: `/codex/planet-${p.id}.webp`, planet: p.id },
      stats: [['Gravity', `${p.gravityScale}×`], ['Orbit', `ring ${p.orbit}`], ['Liquid', p.liquid ? itemNameForBlock(p.liquid) : 'none'], ['Life', life.length ? `${life.length} species` : 'none']],
      body: [
        { h: 'Environment' }, { p: t?.env ?? p.description },
        { h: 'Resources' }, { p: t?.resources ?? '—' },
        { h: 'Hazards' }, { p: t?.hazards ?? '—' },
        { h: 'Structures' }, { p: t?.structures ?? '—' },
        ...(life.length ? [{ h: 'Life' }, { p: life.join(', ') } as Block] : []),
        ...(p.id === 'pyra' || p.id === 'thalassa' ? [{ tip: 'Pyra and Thalassa can be chosen when you create a new single-player world, or reached by starship.' } as Block] : []),
      ],
      tags: ['planet', p.id],
    };
  });
}
function itemNameForBlock(id: number) { return BLOCKS[id]?.name ?? 'none'; }

const BIOMES: Omit<Entry, 'cat'>[] = [
  { id: 'b-forest', title: 'Temperate forest', art: { img: '/codex/planet-verdania.webp' }, summary: 'Verdania’s green hills, trees, flowers and wheat.', body: [{ p: 'Grass, oak-like trees, tall grass, flowers and wild wheat. Grazers, vulpins, hoppers, shellbacks and gliders live here.' }] },
  { id: 'b-ocean', title: 'Oceans & lakes', art: { img: '/codex/planet-thalassa.webp' }, summary: 'Seas, beaches and the fish within.', body: [{ p: 'Sea level is the same on every water world. Beaches of sand ring the shores; minnows school in open water, glowfin appear at night and snappers lurk in the deep.' }] },
  { id: 'b-desert', title: 'Red desert', art: { img: '/codex/planet-rubra.webp' }, summary: 'Rubra’s sands, mesas and pyramids.', body: [{ p: 'Red sand dunes and red-rock mesas, rich in iron. No water at all.' }] },
  { id: 'b-frozen', title: 'Frozen world', art: { img: '/codex/planet-glacius.webp' }, summary: 'Glacius: snowfields and frozen seas.', body: [{ p: 'Snow over stone, ice instead of water. Shaggy white grazers and arctic vulpins live here.' }] },
  { id: 'b-alien', title: 'Glowcap forest', art: { img: '/codex/planet-umbra.webp' }, summary: 'Umbra’s violet moss and giant glowing fungi.', body: [{ p: 'Alien moss on basalt with towering glowcap fungi that light the night.' }] },
  { id: 'b-volcanic', title: 'Volcanic wastes', art: { img: '/codex/planet-pyra.webp' }, summary: 'Pyra’s basalt and lava seas.', body: [{ p: 'Black basalt everywhere, and instead of water, glowing seas of lava. Lava lights the area — and burns.' }] },
  { id: 'b-caves', title: 'Caves & ravines', art: { texture: 'stone' }, summary: 'Under every world: tunnels, ravines and ore.', body: [{ p: 'Tunnels and deep ravines wind beneath every planet. Ore is richest deep down; star crystals glow in the darkest places.' }] },
  { id: 'b-city', title: 'Cities & settlements', art: { glyph: '🏙' }, summary: 'Villages exist; large cities are planned.', status: 'partial', body: [{ p: 'Villages with houses and sentinel droids appear on Verdania and Thalassa.' }, { warn: 'Planned: large cities and settlement biomes.' }] },
];

// ───────────────────────── creatures & droids ─────────────────────────
const CREATURE_TEXT: Partial<Record<CreatureKind, string>> = {
  grazer: 'A shaggy, six-horned herd animal. Herds graze, sleep at night and stampede together when frightened. Rare golden ones exist.',
  vulpin: 'A small fox-like critter with a glowing tail tip. Shy or curious in the wild — feed it meat and it becomes a loyal fighter.',
  scuttler: 'An armoured crystal crab. Territorial and aggressive, it scuttles in groups and hunts in the dark.',
  stalker: 'A tall night hunter. Smart, hunts in packs and sidesteps your attacks.',
  brute: 'An armoured charger. Its core flashes before it rushes — dodge, and it stuns itself on walls.',
  warden: 'The Crystal Warden: a huge, slow, heavily armoured crystalline guardian. The boss of the game.',
  glider: 'A gentle flying manta that drifts in flocks by day and climbs away when frightened.',
  minnow: 'Small schooling fish. The whole school darts away when you swim close. Rare golden minnows exist.',
  glowfin: 'Bioluminescent fish that rise to the shallows at night.',
  snapper: 'A toothy predator fish that bites swimmers — but leaves you alone on the shore.',
  hopper: 'A long-eared critter that bounds away in big leaps. Very shy.',
  shellback: 'A slow grazer with a mossy shell. Tough and calm; wanders in pairs.',
  drone: 'A flying gunship drone. Keeps its distance, strafes and fires energy bolts at night.',
  trooper: 'A hostile combat droid. Patrols in squads, keeps range, aims, fires, and rolls aside when hit.',
  juggernaut: 'A heavy battle droid with a frontal shield. Fires 3-shot bursts and stomps anyone who gets close.',
  sentinel: 'A village security droid. Defends villages from hostiles and only turns on players who attack it.',
  rollo: 'Your rolling scout droid. Fast; ranges ahead and reports hostiles.',
  tinker: 'Your repair droid. Mends you and repairs other droids.',
  sentry: 'Your hovering security droid. Zaps enemies from range.',
  medic: 'Mender, your medical droid. Hovers beside you and heals you and your pets.',
  porter: 'Your worker droid. Harvests ripe crops near you and replants them.',
};
const ACTIVE = { day: 'By day', night: 'At night', any: 'Day and night' } as const;

function creatureEntry(kind: CreatureKind, cat: 'creatures' | 'droids'): Omit<Entry, 'cat'> {
  const s = CREATURE_SPEC[kind];
  const where = planetsWith(kind);
  const tame = kind === 'vulpin' ? 'Tame with raw or grilled meat.' : kind === 'grazer' ? 'Tame with wheat.' : DROID_KINDS.includes(kind) ? 'Build it at a Fabricator; place it to deploy.' : '';
  return {
    id: `c-${kind}`, title: kind === 'medic' ? 'Mender' : cap(kind), subtitle: DROID_KINDS.includes(kind) ? 'Companion droid' : MACHINE_KINDS.has(kind) ? (s.hostile ? 'Hostile machine' : 'Guardian machine') : s.hostile ? 'Hostile creature' : 'Wildlife',
    summary: CREATURE_TEXT[kind] ?? '', art: { img: `/codex/${kind}.webp` },
    stats: [['Health', String(s.health)], ['Speed', s.speed.toFixed(1)], ['Temper', s.hostile ? 'Hostile' : 'Peaceful'], ['Active', ACTIVE[s.activity]], ['Drops', `${itemName(s.drop)} ×${s.dropCount}`], ...(s.flying ? [['Moves', 'Flies'] as [string, string]] : s.role === 'swimmer' ? [['Moves', 'Swims'] as [string, string]] : [])],
    body: [
      { p: CREATURE_TEXT[kind] ?? '' },
      ...(where.length ? [{ h: 'Habitat' } as Block, { p: where.join(', ') } as Block] : []),
      ...(tame ? [{ tip: tame } as Block] : []),
      ...(s.damage ? [{ p: `Deals ${s.damage} damage per hit${s.frontArmor ? ', and takes far less damage from the front' : ''}.` } as Block] : []),
    ],
    tags: [cat, s.role, s.hostile ? 'hostile' : 'peaceful'],
  };
}

// ───────────────────────── factions ─────────────────────────
const FACTIONS: Omit<Entry, 'cat'>[] = [
  { id: 'f-explorers', title: 'Explorers', subtitle: 'You and other players', art: { glyph: '✪' }, summary: 'Suited adventurers sent to the frontier.', body: [{ p: 'Every player is an explorer in an [[Exosuit]]. In multiplayer, explorers share rooms, take on Operations as squads, chat and trade.' }] },
  { id: 'f-outpost', title: 'The Frontier Outpost', subtitle: 'Quartermaster Vex', art: { img: '/codex/sentinel.webp' }, summary: 'The supply camp that gives you missions and trade.', body: [{ p: '[[Quartermaster Vex]] runs the outpost near your landing site. Vex gives the main missions, buys and sells goods for [[Credits]], and offers [[Operation]]s.' }] },
  { id: 'f-helios', title: 'Helios Station traders', art: { planet: 'helios', hue: 45 }, summary: 'The orbital trading post.', status: 'partial', body: [{ p: 'Helios Station orbits between the worlds and is a safe place to trade.' }, { warn: 'Planned: named station characters and station missions.' }] },
  { id: 'f-villages', title: 'Villages & sentinels', art: { img: '/codex/sentinel.webp' }, summary: 'Settlements protected by security droids.', body: [{ p: 'Villages on Verdania and Thalassa are watched over by sentinel droids. They fight hostiles near the village and stay friendly — unless you attack them.' }] },
  { id: 'f-machines', title: 'Rogue machines', subtitle: 'Hostile', art: { img: '/codex/trooper.webp' }, summary: 'Combat droids, juggernauts and drones.', status: 'partial', body: [{ p: 'Squads of combat droids, heavy juggernauts and gunship drones. They hold fortified outposts and labs, guard crashed ships and pyramids, and attack reactors.' }, { warn: 'Planned: the story of who built them and why they turned hostile.' }] },
  { id: 'f-ancients', title: 'The ancient builders', subtitle: 'Vanished', art: { texture: 'cobble' }, summary: 'Whoever built the ruins, pyramids and shrines.', status: 'planned', body: [{ p: 'Only their structures remain. Their story is planned for future updates.' }] },
  { id: 'f-banner', title: 'Faction banners', art: { item: 'banner' }, summary: 'Show your colours in your base.', body: [{ p: 'Craft Faction Banners (crimson with a gold eight-point star) to decorate your base.' }, { warn: 'Planned: choosing and joining factions.' }] },
];

// ───────────────────────── weapons ─────────────────────────
function weaponEntries(): Omit<Entry, 'cat'>[] {
  return Object.values(ITEMS).filter((d) => d.kind === 'weapon').map((d) => ({
    id: `w-${d.id}`, title: d.name, subtitle: d.ammo ? 'Ranged' : 'Melee', art: { item: d.id },
    summary: d.info ?? (d.ammo ? `Ranged weapon using ${itemName(d.ammo)}.` : 'Close-range weapon.'),
    stats: [['Damage', String(d.damage ?? '—')], ['Range', `${d.range ?? 3.5} blocks`], ['Rate', `${(1 / (d.cooldown ?? 0.5)).toFixed(1)}/s`], ...(d.ammo ? [['Ammo', itemName(d.ammo)] as [string, string]] : []), ...(d.light ? [['Light', 'Glows'] as [string, string]] : [])],
    body: [{ p: d.info ?? '' }, { tip: 'Upgrade it in the Suit Bay (G) for more damage.' }],
    tags: ['weapon', d.style ?? ''],
  }));
}

// ───────────────────────── vehicles ─────────────────────────
const VEHICLES: Omit<Entry, 'cat'>[] = [
  { id: 'v-starship', title: 'Corsair starship', art: { item: 'starship' }, summary: 'Your ship between the worlds.', stats: [['Cost', '16 metal plates · 8 energy cells · 4 glass · 4 star crystals'], ['Station', 'Fabricator']], body: [
    { steps: ['Craft it at a Fabricator, or earn it from Vex’s “Wings of Metal” mission.', 'Place it, look at it, and use/place to board.', 'Steer by looking. Climb above the clouds to reach orbit.', 'Choose a destination on the star map — jumps use energy cells.', 'Land, then use/place to step out.'] },
    { diagram: 'starmap' },
  ] },
  { id: 'v-planned', title: 'Ground vehicles', art: { glyph: '🚙' }, summary: 'Rovers, speeders and mounts.', status: 'planned', body: [{ warn: 'Planned: ground vehicles are not in the game yet.' }] },
];

// ───────────────────────── blocks ─────────────────────────
function blockEntries(): Omit<Entry, 'cat'>[] {
  return Object.values(BLOCKS).filter((b) => b.id !== 0).map((b) => {
    const tex = TEXTURES[FACE_LAYER[b.id * 3 + 1]] as TextureName | undefined;
    return {
      id: `bk-${b.id}`, title: b.name, art: tex ? { texture: tex } : { glyph: '▣' },
      summary: `${b.solid === false ? 'Non-solid' : 'Solid'} block${b.emissive ? ' that gives off light' : ''}.`,
      stats: [['Hardness', !Number.isFinite(b.hardness) ? 'Unbreakable' : `${b.hardness} s by hand`], ['Drops', b.drop ? itemName(b.drop) : 'itself'], ...(b.emissive ? [['Light', 'Yes'] as [string, string]] : [])],
      body: [{ p: `${b.name}${b.drop ? ` drops ${itemName(b.drop)} when mined` : ' can be mined and placed again'}${b.emissive ? ' and lights up its surroundings' : ''}.` }],
      tags: ['block'],
    };
  });
}

// ───────────────────────── technology ─────────────────────────
const TECH: Omit<Entry, 'cat'>[] = [
  { id: 't-table', title: 'Crafting Table', art: { texture: 'workbench_top' }, summary: 'The 3×3 crafting grid.', body: [{ p: 'Made from 4 planks. Place it and use it for tools, swords, the bow, arrows, kunai and bread.' }] },
  { id: 't-fab', title: 'Fabricator', art: { texture: 'fabricator_top' }, summary: 'Advanced crafting: iron, energy gear, droids, starship.', body: [{ p: 'Built from cobblestone, planks and coal around a table. Smelts iron and builds photon sabers, energy guns, droids, decoration blocks and the starship.' }, { diagram: 'techtree' }] },
  ...SUIT_LIST.map((s) => ({ id: `t-suit-${s.id}`, title: `${s.name} suit`, subtitle: s.role, art: { glyph: '⬢' }, summary: s.description, stats: [['Role', s.role], ['Unlock', s.unlock ? `${s.unlock.credits} credits + materials` : 'Starting suit']] as [string, string][], body: [{ p: s.description }, { p: `Abilities: ${s.abilities.map((a) => ABILITIES[a].name).join(', ')}.` }] })),
  ...Object.values(ABILITIES).map((a) => ({ id: `t-ab-${a.id}`, title: a.name, subtitle: 'Exosuit ability', art: { glyph: '✧' }, summary: a.description, stats: [['Energy', `${a.cost[0]}`], ['Cooldown', `${a.cooldown[0]} s`]] as [string, string][], body: [{ p: a.description }, { tip: 'Rank it up with ability points in the Suit Bay: cheaper, faster and stronger.' }] })),
  { id: 't-lights', title: 'Lights', art: { item: 'torch' }, summary: 'Torches, Star Lamps and Light Strips.', body: [{ p: 'Torches, Star Lamps and Light Strips light your base. Holding a torch, lamp or photon saber lights the area around you.' }] },
  { id: 't-farming', title: 'Farming', art: { item: 'wheat' }, summary: 'Hoe, seeds, wheat and bread.', body: [{ steps: ['Till grass with a hoe.', 'Plant seeds.', 'Wait for wheat to ripen, then harvest.', 'Bake bread at the Crafting Table.'] }, { p: 'A Porter droid harvests and replants for you.' }] },
  { id: 't-ops', title: 'Operations', art: { glyph: '⚔' }, summary: 'Optional missions from Vex.', body: [{ list: Object.values(OP_INFO).map((o) => `${o.icon} ${o.name} — ${o.brief}`) }] },
];

// ───────────────────────── survival ─────────────────────────
const SURVIVAL: Omit<Entry, 'cat'>[] = [
  { id: 'sv-bars', title: 'Health, food and stamina', art: { item: 'cooked_meat' }, summary: 'The three basic bars.', body: [{ list: ['Health: 20 points. Regenerates while you are fed.', 'Food: 20 points. Drains over time; eat bread, apples, grilled meat or fish.', 'Stamina: used by sprinting, refills when you rest.'] }, { tip: 'Grilled food restores far more than raw food.' }] },
  { id: 'sv-shields', title: 'Shields and energy', art: { item: 'energy_cell' }, summary: 'Your exosuit’s protection.', body: [{ p: '[[Shields]] absorb damage first and recharge after 3 seconds out of combat. [[Energy]] powers abilities and refills on its own.' }] },
  { id: 'sv-night', title: 'Day and night', art: { glyph: '☾' }, summary: 'A full day lasts 10 minutes.', body: [{ diagram: 'daynight' }, { p: 'Hostiles spawn far more at night. Build shelter, light it, and stay inside — or go hunting if you are well armed.' }] },
  { id: 'sv-hazards', title: 'Hazards', art: { texture: 'lava' }, summary: 'Lava, falls, deep water and more.', body: [{ list: ['Lava burns: 2 damage every half second.', 'Long falls hurt.', 'Snappers bite swimmers.', 'Rain makes everything wet and slippery-looking (just for show).'] }] },
  { id: 'sv-tips', title: 'Top survival tips', art: { glyph: '💡' }, summary: 'Ten things veterans wish they knew.', body: [{ list: ['Craft a stone pickaxe first.', 'Torches before nightfall.', 'Farm early — bread is easy food.', 'Grill meat and fish at a Fabricator.', 'Brutes flash before charging: dodge.', 'Hit juggernauts from behind.', 'Keep energy for an emergency Phase Dash.', 'Tame a vulpin — it fights for you.', 'Build a Mender droid to heal you.', 'Export your world backups from the menu.'] }] },
];

// ───────────────────────── assemble ─────────────────────────
const withCat = (cat: CatId, list: Omit<Entry, 'cat'>[]): Entry[] => list.map((e) => ({ ...e, cat }));
const ORGANIC = (Object.keys(CREATURE_SPEC) as CreatureKind[]).filter((k) => !MACHINE_KINDS.has(k));
const MACHINES = (Object.keys(CREATURE_SPEC) as CreatureKind[]).filter((k) => MACHINE_KINDS.has(k));

export const ENTRIES: Entry[] = [
  ...withCat('start', GUIDE),
  ...withCat('story', STORY),
  ...withCat('objectives', OBJECTIVES),
  ...withCat('planets', planetEntries()),
  ...withCat('creatures', ORGANIC.map((k) => creatureEntry(k, 'creatures'))),
  ...withCat('droids', MACHINES.map((k) => creatureEntry(k, 'droids'))),
  ...withCat('factions', FACTIONS),
  ...withCat('weapons', weaponEntries()),
  ...withCat('vehicles', VEHICLES),
  ...withCat('blocks', blockEntries()),
  ...withCat('technology', TECH),
  ...withCat('biomes', BIOMES),
  ...withCat('survival', SURVIVAL),
  ...withCat('glossary', Object.entries(GLOSSARY).map(([t, d]) => ({ id: `gl-${t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, title: t, art: { glyph: 'Aa' }, summary: d, body: [{ p: d }] }))),
];

export const GUIDE_IDS = GUIDE.map((g) => g.id);
export const entry = (id: string) => ENTRIES.find((e) => e.id === id);
export const inCategory = (cat: CatId) => ENTRIES.filter((e) => e.cat === cat);

/** Plain text of an entry (for search). */
export function entryText(e: Entry) {
  return [e.title, e.subtitle, e.summary, ...(e.tags ?? []), ...e.body.flatMap((b) => ('p' in b ? [b.p] : 'h' in b ? [b.h] : 'list' in b ? b.list : 'steps' in b ? b.steps : 'tip' in b ? [b.tip] : 'warn' in b ? [b.warn] : 'keys' in b ? b.keys.flat() : []))]
    .filter(Boolean).join(' ').replace(/\[\[|\]\]/g, '').toLowerCase();
}

/** Ranked search: title matches first, then summary, then body. */
export function searchCodex(q: string, limit = 30): Entry[] {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: [Entry, number][] = [];
  for (const e of ENTRIES) {
    const t = e.title.toLowerCase(), s = e.summary.toLowerCase(), all = entryText(e);
    let score = 0;
    for (const w of words) {
      if (!all.includes(w)) { score = -1; break; }
      score += t.startsWith(w) ? 6 : t.includes(w) ? 4 : s.includes(w) ? 2 : 1;
    }
    if (score > 0) scored.push([e, score]);
  }
  return scored.sort((a, b) => b[1] - a[1]).slice(0, limit).map(([e]) => e);
}
