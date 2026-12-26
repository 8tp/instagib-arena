import * as THREE from 'three';

// For pictures with nothing behind them. What only adds light must not make them solid: a
// glow is drawn on a square, and with its alpha counted that square is black.
export function lightOnly(root: THREE.Object3D): void {
  root.traverse((o) => {
    const { material } = o as THREE.Mesh;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      if (m.blending !== THREE.AdditiveBlending) continue;
      m.blending = THREE.CustomBlending;
      m.blendSrc = m.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
      m.blendDst = THREE.OneFactor;
      m.blendSrcAlpha = THREE.ZeroFactor;
      m.blendDstAlpha = THREE.OneFactor;
    }
  });
}
