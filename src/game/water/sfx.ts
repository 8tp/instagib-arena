// Every sound the pool asks for, in one place. Quiet unless a match is running:
// it puts the sounds in (setWaterSound, sounds.ts).
//
//   in        a body goes in            volume by how hard; `big` from ~9 m/s down
//   out       a body leaves the water
//   swim      a stroke, every 3.8 m swum at the surface
//   wade      a step in water up to the waist, every 2.6 m
//   shot      a rail passes through the surface
//   plume     a boost goes off under water
//   under     the camera goes under (true) / comes up (false): muffle the mix
//   pumps     the warning before the tide rises (once, room-wide)
//   rising    0..1 how hard water is pouring in: a loop at the middle of the
//             diving well (x 9.25, z 0), called every frame
//   draining  0..1 the drain in the same place: a loop there, every frame

export type WaterSound = {
  world(name: 'in' | 'in-big' | 'out' | 'swim' | 'wade' | 'shot' | 'plume', x: number, y: number, z: number, volume: number): void;
  under(on: boolean): void;
  pumps(): void;
  rising(v: number): void;
  draining(v: number): void;
};

const QUIET: WaterSound = { world() {}, under() {}, pumps() {}, rising() {}, draining() {} };
export const waterSound: { sink: WaterSound } = { sink: QUIET };
export function setWaterSound(sink: WaterSound | null): void {
  waterSound.sink = sink ?? QUIET;
}
