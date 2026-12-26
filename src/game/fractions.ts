// V8 keeps a field that has only ever held whole numbers in a way of its own. The first
// fraction in it changes what kind of object it is, and throws away everything compiled
// for that kind: when it is the camera's zoom, all of the drawing, on the frame of the
// first shot. So what lives through a match holds one fraction before the match does.
export function holdsFractions<T extends object>(o: T, fields: readonly string[]): T {
  const f = o as Record<string, number>;
  for (const k of fields) {
    const v = f[k];
    f[k] = 0.5;
    f[k] = v;
  }
  return o;
}
