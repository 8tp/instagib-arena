// Where the stick was since the last upload, for the server's check: the average over the
// frames in between, and how long those were. Not with a sensor: that turns the view too.
import type { StickSample } from '../game/netcodec';

export class Trail {
  private x = 0;
  private y = 0;
  private zoom = 0;
  private took = 0;
  private level = false;
  private on = false;
  private broken = false; // something else turned the view since the last upload

  add(x: number, y: number, zoom: number, dt: number, level: boolean): void {
    this.on = true;
    this.x += x * dt;
    this.y += y * dt;
    this.zoom += zoom * dt;
    this.took += dt;
    this.level ||= level;
  }
  // Something else may have turned the view: nothing is said about it.
  drop(): void {
    this.on = false;
    this.broken = true;
  }
  // For an upload; null: nothing to say. Two uploads in one frame: the second took no time.
  take(): StickSample | null {
    const by = this.took > 0 ? 1 / this.took : 0;
    const s = this.on && !this.broken ? { x: this.x * by, y: this.y * by, took: this.took, zoom: this.zoom * by, level: this.level } : null;
    this.x = this.y = this.zoom = this.took = 0;
    this.level = this.broken = false;
    return s;
  }
}
