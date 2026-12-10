export type Facing = 1 | -1;

export interface KittyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Facing;
  scale: number;
}

export function createKitty(initial: Partial<KittyState> = {}): KittyState {
  return {
    x: 200,
    y: 600,
    vx: 0,
    vy: 0,
    facing: 1,
    scale: 2,
    ...initial,
  };
}
