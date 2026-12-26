// The boxes of the page that go along with somebody in the picture: the card beside the one
// you look at, what the two of a trade say (screens/plaza/spots.ts). React only decides
// whether they are there; they are moved here, every frame.
import * as THREE from 'three';
import { plazaSpots } from '../../screens/plaza/spots';
import type { Vec3 } from '../types';

export type Sign = keyof typeof plazaSpots;
const at = new THREE.Vector3();
const BESIDE = 0.62; // m from the middle of the person to the card
const EDGE = 12; // px it stays off the edge of the picture

export class Signs {
  // How large what stands in the box is. Read once for each: asking the page lays it out.
  private size: { of: Element; w: number; h: number; in: number } | null = null;

  // `feet`: whose, or null; `up`: m over them.
  place(sign: Sign, feet: Vec3 | null, up: number, camera: THREE.PerspectiveCamera, w: number, h: number): void {
    const el = plazaSpots[sign];
    if (!el) return;
    if (feet) at.set(feet.x, feet.y + up, feet.z).applyMatrix4(camera.matrixWorldInverse);
    if (!feet || at.z > -0.1) return void (el.style.visibility = 'hidden');
    if (sign === 'near') at.x += BESIDE;
    at.applyMatrix4(camera.projectionMatrix);
    let x = (at.x * 0.5 + 0.5) * w;
    let y = (0.5 - at.y * 0.5) * h;
    const card = sign === 'near' && el.firstElementChild;
    if (card instanceof HTMLElement) { // whole, in the picture
      if (this.size?.of !== card || this.size.in !== w * h) this.size = { of: card, w: card.offsetWidth, h: card.offsetHeight, in: w * h };
      x = Math.max(EDGE, Math.min(w - this.size.w - EDGE, x));
      y = Math.max(EDGE, Math.min(h - this.size.h - EDGE, y));
    }
    el.style.left = el.style.top = '0px';
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    el.style.visibility = 'visible';
  }
}
