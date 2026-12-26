// How much light a robot and its gun may mirror.
//
// The lamps of the reflection room are tens of times brighter than white, and the
// sun is no less in the clear coat. A flat plate mirrors one over its whole face:
// from across an arena that is a glint, and it stays. Where a robot fills the screen
// it is a white thigh in a cloud of glow, and the shape and the dye are gone. So the
// large views draw inside `large()`: what a surface mirrors keeps its colour and
// flattens out below the limit. In play the limit is out of reach.

const PLAY = 1e4;
const LARGE = 0.7;
export const SHINE = { value: PLAY };

export function large<T>(draw: () => T): T {
  const was = SHINE.value;
  SHINE.value = LARGE;
  try {
    return draw();
  } finally {
    SHINE.value = was;
  }
}

// The share of mirrored light `c` that stays: all of it below the limit's knee.
export const SHINE_PARS = /* glsl */ `
uniform float uShine;
float igShine(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  float k = uShine * 0.55;
  return m > k ? (k + (uShine - k) * (1.0 - exp((k - m) / (uShine - k)))) / m : 1.0;
}
`;
// After #include <lights_fragment_end>. One limit for everything a surface mirrors:
// lamps, room and sun, in the paint and in the clear coat over it.
export const SHINE_END = /* glsl */ `
{
  vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
#ifdef USE_CLEARCOAT
  mirrored += (clearcoatSpecularDirect + clearcoatSpecularIndirect) * material.clearcoat;
#endif
  float stays = igShine(mirrored);
  reflectedLight.directSpecular *= stays;
  reflectedLight.indirectSpecular *= stays;
#ifdef USE_CLEARCOAT
  clearcoatSpecularDirect *= stays;
  clearcoatSpecularIndirect *= stays;
#endif
}
`;
