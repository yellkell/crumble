import { createComponent, Types } from '@iwsdk/core';

export const Weapons = { Rocket: 'rocket', Charge: 'charge' } as const;

/** Single source of truth for anything a player, test or HUD wants to read. */
export const GameState = createComponent('GameState', {
  weapon: { type: Types.Enum, enum: Weapons, default: Weapons.Rocket },
  score: { type: Types.Float32, default: 0 },
  tonnes: { type: Types.Float32, default: 0 },
  buildingsDown: { type: Types.Int32, default: 0 },
  chargesPlaced: { type: Types.Int32, default: 0 },
  activeBodies: { type: Types.Int32, default: 0 },
  overloadedColumns: { type: Types.Int32, default: 0 },
  /** This run: the clock starts at the first shot and stops when the last building falls. */
  seconds: { type: Types.Float32, default: 0 },
  shots: { type: Types.Int32, default: 0 },
  finished: { type: Types.Boolean, default: false },
  /** Kept on this device; 0 until the city has been levelled once. */
  bestScore: { type: Types.Int32, default: 0 },
  bestSeconds: { type: Types.Float32, default: 0 },
});

/** A rigid body that broke off the city; `slot` indexes DestructionSystem's records. */
export const Chunk = createComponent('Chunk', {
  slot: { type: Types.Int32, default: -1 },
});
