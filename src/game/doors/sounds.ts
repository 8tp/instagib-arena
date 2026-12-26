// Puts the ears for a map with noclip doors into the running match, and takes
// them out: the hum of each room, the doors and the lamps (sfx/rooms.ts). They
// are fetched when such a map is shown.
import type { SoundManager } from '../audio';
import type { RoomSoundName, Rooms } from '../sfx/rooms';
import { setRoomSound } from '../water/room-sfx';
import { setDoorSound } from './sfx';

let turn = 0;

export function setHouseSounds(audio: SoundManager | null): void {
  const mine = ++turn;
  setDoorSound(null);
  setRoomSound(null);
  audio?.setEars(null);
  if (!audio) return;
  void import('../sfx/rooms').then(({ Rooms }) => {
    if (mine !== turn) return;
    let rooms: Rooms | null = null;
    audio.setEars((engine) => (rooms = new Rooms(engine)));
    const play = (name: RoomSoundName, x: number, y: number, z: number, volume: number) => {
      rooms?.play(name, x, y, z, volume);
    };
    setDoorSound({ through: (x, y, z, v) => play('through', x, y, z, v), stir: (x, y, z, v) => play('stir', x, y, z, v) });
    setRoomSound({ lamps: play });
  }, () => {}); // offline: the map's ordinary sound
}
