// "Brightness" and "Tint" of a painted map (Settings, Video), on its built walls.
import * as THREE from 'three';
import { isLowArenaMaterial } from './low-material';

export function styleWorld(mesh: THREE.Object3D, tint: THREE.Color, brightness: number): void {
  const intensity = brightness * 1.6;
  mesh.traverse((obj) => {
    const mat = (obj as THREE.Mesh).material;
    const apply = (m: THREE.Material) => {
      const sm = m as THREE.MeshStandardMaterial;
      const surface = (sm.isMeshStandardMaterial && sm.emissiveMap) || isLowArenaMaterial(m);
      if (!surface) return; // textured surfaces only
      sm.color.copy(tint);
      sm.emissive.copy(tint);
      sm.emissiveIntensity = intensity;
    };
    if (Array.isArray(mat)) mat.forEach(apply);
    else if (mat) apply(mat);
  });
}
