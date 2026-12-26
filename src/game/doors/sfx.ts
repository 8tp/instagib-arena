// Every sound the noclip doors ask for. Quiet until somebody fills `sink` in
// (setDoorSound); game.ts gives it a small built-in one, which
// recordings can replace.
//
//   through   somebody goes through: called once for each end, at that end, in
//             the same moment as the ripple. Everybody hears both.
//   stir      somebody is about to come out here (0.4 s before at a run): the
//             sheet shivers and gives a low breath. The one warning there is,
//             the same for everybody at every graphics level.

export type DoorSound = {
  through(x: number, y: number, z: number, volume: number): void;
  stir(x: number, y: number, z: number, volume: number): void;
};
const QUIET: DoorSound = { through() {}, stir() {} };
export const doorSound: { sink: DoorSound } = { sink: QUIET };
export function setDoorSound(sink: DoorSound | null): void {
  doorSound.sink = sink ?? QUIET;
}
