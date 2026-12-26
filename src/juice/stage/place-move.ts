// From the street to the dressing room and back, in 200 ms: the camera goes to
// your robot, the floor lifts it out of the street and the wall drops in behind.
// The stage puts everything where it belongs in the new place first; this only
// blends from where things were. So it can be cut short or turned around at any
// moment, and with motion off it simply doesn't run.
import * as THREE from 'three';
import { level } from '../level';
import { clamp01, ease, lerp } from '../spring';

export const MOVE_MS = 200;
const RISE = 1.3; // m the floor comes up
const DROP = 7; // m the wall comes down

export type MoveParts = {
  cam: THREE.PerspectiveCamera;
  robot: THREE.Object3D | null;
  room: THREE.Object3D | null; // [wall, floor]
  lamp: THREE.SpotLight;
  exposure: number;
  bloom: number;
};
type Shot = { pos: THREE.Vector3; turn: THREE.Quaternion; fov: number; robot: { pos: THREE.Vector3; yaw: number; size: number } | null; lamp: THREE.Vector3; aim: THREE.Vector3; color: THREE.Color; power: number; exposure: number; bloom: number; room: number };

export class PlaceMove {
  private from: Shot | null = null;
  private t = 0;
  private inside = 0; // how much of the room is up, 0..1
  private goal = 0;
  // Where the robot was in the last picture, as the camera saw it. The page may
  // already have given it its next place when the move begins.
  private readonly last = { pos: new THREE.Vector3(), yaw: 0, size: 1, shown: false };

  get on(): boolean {
    return this.from !== null;
  }

  // After every picture.
  saw(cam: THREE.Camera, robot: THREE.Object3D | null): void {
    const l = this.last;
    l.shown = !!robot?.visible;
    if (!robot) return;
    cam.worldToLocal(l.pos.copy(robot.position));
    l.yaw = robot.rotation.y;
    l.size = robot.scale.x;
  }

  // Before the stage changes anything. `toRoom`: where it goes.
  begin(p: MoveParts, toRoom: boolean): void {
    if (level() === 'off') return this.end(p, toRoom);
    this.from = {
      pos: p.cam.position.clone(), turn: p.cam.quaternion.clone(), fov: p.cam.fov,
      // As the camera sees it: it then goes straight across the screen.
      robot: p.robot && this.last.shown ? { pos: this.last.pos.clone(), yaw: this.last.yaw, size: this.last.size } : null,
      lamp: p.lamp.position.clone(), aim: p.lamp.target.position.clone(), color: p.lamp.color.clone(), power: p.lamp.intensity,
      exposure: p.exposure, bloom: p.bloom, room: this.inside,
    };
    this.t = 0;
    this.goal = toRoom ? 1 : 0;
  }

  // After the stage put everything at its goal. False on the last frame.
  step(dt: number, p: MoveParts): boolean {
    const f = this.from;
    if (!f) return false;
    // Building the new page may have held up the first picture: that time is not
    // taken off the move.
    this.t += ((this.t ? dt : Math.min(dt, 1 / 60)) * 1000) / MOVE_MS;
    const k = clamp01(this.t);
    const e = ease.out3(k);
    if (p.robot && f.robot) p.cam.worldToLocal(p.robot.position);
    p.cam.position.lerpVectors(f.pos, p.cam.position, e);
    p.cam.quaternion.slerpQuaternions(f.turn, p.cam.quaternion.clone(), e);
    p.cam.fov = lerp(f.fov, p.cam.fov, e);
    p.cam.updateProjectionMatrix();
    p.cam.updateMatrixWorld();
    if (p.robot && f.robot) {
      p.cam.localToWorld(p.robot.position.lerpVectors(f.robot.pos, p.robot.position, e));
      p.robot.rotation.y = lerp(f.robot.yaw, p.robot.rotation.y, e);
      p.robot.scale.setScalar(lerp(f.robot.size, p.robot.scale.x, e));
    }
    p.lamp.position.lerpVectors(f.lamp, p.lamp.position, e);
    p.lamp.target.position.lerpVectors(f.aim, p.lamp.target.position, e);
    p.lamp.target.updateMatrixWorld();
    p.lamp.color.lerpColors(f.color, p.lamp.color.clone(), e);
    p.lamp.intensity = lerp(f.power, p.lamp.intensity, e);
    p.exposure = lerp(f.exposure, p.exposure, e);
    p.bloom = lerp(f.bloom, p.bloom, e);
    // The floor goes with the robot; the wall falls, and leaves faster than it came.
    this.inside = lerp(f.room, this.goal, e);
    if (p.room) {
      p.room.visible = true;
      const [wall, floor] = p.room.children;
      const gone = this.goal ? (1 - f.room) * (1 - clamp01(k * 1.25) ** 2) : 1 - f.room * (1 - ease.in(k));
      if (wall) wall.position.y = (wall.userData.y ??= wall.position.y) + DROP * gone;
      if (floor) floor.position.y = (floor.userData.y ??= floor.position.y) - RISE * (1 - this.inside);
    }
    if (k < 1) return true;
    this.end(p, this.goal === 1);
    return false;
  }

  private end(p: MoveParts, toRoom: boolean): void {
    this.from = null;
    this.inside = this.goal = toRoom ? 1 : 0;
    if (!p.room) return;
    p.room.visible = toRoom;
    for (const o of p.room.children) if (o.userData.y !== undefined) o.position.y = o.userData.y as number;
  }
}
