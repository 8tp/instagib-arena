// What the yellow floor over the pools asks of the sound (room-lights.ts).
// Quiet until somebody fills `sink` in.
//
//   lamps   a block of ceiling lamps goes out (`out`: a clunk, and that block's
//           hum stops) or strikes again (`strike`: a tick, a ping, hum back)

export type RoomSound = {
  lamps(what: 'out' | 'strike', x: number, y: number, z: number, volume: number): void;
};
const QUIET: RoomSound = { lamps() {} };
export const roomSound: { sink: RoomSound } = { sink: QUIET };
export function setRoomSound(sink: RoomSound | null): void {
  roomSound.sink = sink ?? QUIET;
}
