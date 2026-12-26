// Draws the pictures of items on the staff page, the same ones as in the Locker. The
// page has no game running to borrow a renderer from, so it gets a small one of its own.
import * as THREE from 'three';
import { createScene } from '../game/renderer';
import { lendPictures } from '../screens/pictures';
import { Studio } from '../screens/stage/studio';

export function lend(): void {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  lendPictures(new Studio(r, createScene(r).environment as THREE.Texture | null).make);
}
