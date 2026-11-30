/** Horizontal chunk size (configurable at build time; 16 is the default). */
export const CHUNK_SIZE = 16;
/** World height in blocks. Kept modest for low-memory devices (iPad 4 GB). */
export const WORLD_HEIGHT = 96;
export const SEA_LEVEL = 32;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT;

/** Player physics constants (blocks / second). Shared by client and server validation. */
export const PLAYER = {
  width: 0.6,
  height: 1.8,
  eyeHeight: 1.62,
  walkSpeed: 4.3,
  sprintSpeed: 6.4,
  flySpeed: 11,
  jumpVelocity: 8.2,
  gravity: 26,
  reach: 6,
} as const;

export const MAX_PLAYERS_PER_ROOM = 8;
export const SAVE_VERSION = 2;
