// Where every number in the corner comes from (docs/casino.md, "Fair").
//
// A round's numbers are HMAC-SHA256(secret, "yours:n:block"), block = 0, 1, 2 …, read as
// 32-bit numbers from the left. `secret` is the server's (its SHA-256 is known before),
// `yours` the player's, `n` the number of the round, which never comes twice. The rules
// (rules.ts) take what they need in a fixed order, so the same three always give the same
// round: the server plays from them, and a browser can play any past one again (check.ts).

// A whole number from 0 to n - 1, each exactly as likely as the others.
export type Draw = (n: number) => number;

const ALL = 2 ** 32;
export function drawFrom(block: (i: number) => Uint8Array): Draw {
  let bytes: Uint8Array = new Uint8Array(0);
  let [next, at] = [0, 0];
  const word = (): number => {
    if (at + 4 > bytes.length) [bytes, at] = [block(next++), 0];
    const w = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
    at += 4;
    return w;
  };
  return (n) => {
    if (!Number.isInteger(n) || n < 1 || n > ALL) throw new RangeError(`draw(${n})`);
    // What is over a whole number of times n is thrown away: it would make the small ones likelier.
    const fair = ALL - (ALL % n);
    for (;;) {
      const w = word();
      if (w < fair) return w % n;
    }
  };
}
export const blockText = (yours: string, n: number, block: number): string => `${yours}:${n}:${block}`;

// `count` different ones out of 0 … of - 1, in the order they come. `taken` can go on where
// an earlier call stopped: it is the whole pack, the drawn ones in front.
export const pack = (of: number): number[] => Array.from({ length: of }, (_, i) => i);
export function take(draw: Draw, from: number[], drawn: number, count: number): number[] {
  for (let i = drawn; i < drawn + count; i++) {
    const j = i + draw(from.length - i);
    [from[i], from[j]] = [from[j], from[i]];
  }
  return from.slice(drawn, drawn + count);
}
