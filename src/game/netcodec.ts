// THREE-free binary codec for the two HOT, high-rate game messages: the per-tick
// state snapshot (server→client) and the position upload (client→server). These
// dominate the wire and the JSON.parse cost at 64Hz; everything else (join, kill,
// meta, chat, vote…) stays JSON because it's rare and/or structural.
//
// Layout is little-endian via DataView. Player ids are server-generated ASCII
// (base36/hex), length-prefixed. State positions and angles are quantized i16s;
// client uploads remain f32 so the server can resample movement before choosing
// the exact pose that both the snapshot and lag-comp history use.
//
// Shared verbatim by client (browser, ArrayBuffer) and server (Node, Buffer) —
// `toView` adapts either into a DataView. This module imports nothing.

const BIN_STATE_F32 = 1; // legacy server → client state snapshot
export const BIN_POS = 2; // client → server: a position update (legacy, no sim tick)
export const BIN_STATE = 3; // quantized server → client state snapshot
export const BIN_POS_TICK = 4; // client → server: a position update stamped with its sim tick

// The same snapshot in about half the bytes, with the same values: seat numbers for ids
// (they come with the names, in `meta`), counters as long as they need to be. Only for
// a client that asked for it (`hello`).
export const BIN_STATE_SEATS = 5;

// BIN_POS_TICK flags.
// HOLD: every sim tick between the previous upload and this one had the
// previous upload's pose (the client skipped sends because nothing changed, or
// its sim was frozen). The server fills that gap with a hold instead of
// interpolating across it; without the flag (e.g. a datagram was lost) it
// interpolates.
export const POS_FLAG_HOLD = 1;

export type BinStatePlayer = {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  frags: number;
  deaths: number;
  invulnMs: number;
  ping: number;
  seat?: number; // this player's number in the room, 0–255
};

const STATE_HEADER = 1 + 8 + 8 + 1; // tag + t(f64) + resumeAt(f64) + count(u8)
const POS_BYTES = 1 + 5 * 4; // tag + 5×f32
const POS_TICK_BYTES = POS_BYTES + 4 + 1; // + sim tick (u32) + flags (u8)
// Behind it, when nothing but a stick turned the view (server/stick-check.ts): where the
// stick was since the last upload. A server that knows nothing of it reads past it.
const STICK_BYTES = 2 + 2 + 2 + 1 + 1;
export type StickSample = {
  x: number; // right, -1 to 1, on average …
  y: number; // … and down
  took: number; // s, of the frames it is the average of
  zoom: number; // how far in, 0 to 1
  level: boolean; // "Center view" was on its way: up and down without the stick
};
const STATE_COORD_SCALE = 256; // 3.9mm precision, ±128m range (online maps are within ±40m)
const STATE_ANGLE_SCALE = 32767 / Math.PI;

const clampU16 = (n: number) => (n <= 0 ? 0 : n >= 65535 ? 65535 : n | 0);
const clampI16 = (n: number) => (n <= -32768 ? -32768 : n >= 32767 ? 32767 : n | 0);

// Exported so the server can write the exact wire-representable pose into
// lag-comp history before encodeState. That preserves render == rewind despite
// downstream quantization.
export const quantizeStateCoord = (n: number): number =>
  clampI16(Math.round(n * STATE_COORD_SCALE)) / STATE_COORD_SCALE;

const encodeStateCoord = (n: number): number => clampI16(Math.round(n * STATE_COORD_SCALE));
const decodeStateCoord = (n: number): number => n / STATE_COORD_SCALE;
const encodeStateAngle = (n: number): number => {
  const wrapped = ((n + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return clampI16(Math.round(wrapped * STATE_ANGLE_SCALE));
};
const decodeStateAngle = (n: number): number => n / STATE_ANGLE_SCALE;

// Wrap a browser ArrayBuffer or a Node Buffer/typed array as a DataView.
export function toView(data: ArrayBuffer | ArrayBufferView): DataView {
  if (data instanceof ArrayBuffer) return new DataView(data);
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

export function encodeState(t: number, players: BinStatePlayer[], resumeAt: number): Uint8Array<ArrayBuffer> {
  const n = Math.min(players.length, 255);
  let size = STATE_HEADER;
  for (let i = 0; i < n; i++) size += 1 + Math.min(players[i].id.length, 255) + 5 * 2 + 4 * 2;
  const dv = new DataView(new ArrayBuffer(size));
  let o = 0;
  dv.setUint8(o, BIN_STATE); o += 1;
  dv.setFloat64(o, t, true); o += 8;
  dv.setFloat64(o, resumeAt, true); o += 8;
  dv.setUint8(o, n); o += 1;
  for (let i = 0; i < n; i++) {
    const p = players[i];
    const idLen = Math.min(p.id.length, 255);
    dv.setUint8(o, idLen); o += 1;
    for (let j = 0; j < idLen; j++) { dv.setUint8(o, p.id.charCodeAt(j) & 0xff); o += 1; }
    dv.setInt16(o, encodeStateCoord(p.x), true); o += 2;
    dv.setInt16(o, encodeStateCoord(p.y), true); o += 2;
    dv.setInt16(o, encodeStateCoord(p.z), true); o += 2;
    dv.setInt16(o, encodeStateAngle(p.yaw), true); o += 2;
    dv.setInt16(o, encodeStateAngle(p.pitch), true); o += 2;
    dv.setUint16(o, clampU16(p.frags), true); o += 2;
    dv.setUint16(o, clampU16(p.deaths), true); o += 2;
    dv.setUint16(o, clampU16(p.invulnMs), true); o += 2;
    dv.setUint16(o, clampU16(p.ping), true); o += 2;
  }
  return new Uint8Array(dv.buffer);
}

// tag · t as u48 ms · count, its top bit saying whether resumeAt (f64) follows · rows of
// seat, five i16 and four numbers of 7 bits a byte.
const SEATS_HEADER = 1 + 6 + 1;
const RESUME_BIT = 0x80;

export function encodeStateSeats(t: number, players: BinStatePlayer[], resumeAt: number): Uint8Array<ArrayBuffer> {
  const n = Math.min(players.length, 127);
  const dv = new DataView(new ArrayBuffer(SEATS_HEADER + 8 + n * (1 + 5 * 2 + 4 * 3)));
  let o = 0;
  const count = (value: number) => {
    let left = clampU16(value);
    while (left > 127) { dv.setUint8(o++, (left & 127) | 128); left >>= 7; }
    dv.setUint8(o++, left);
  };
  dv.setUint8(o, BIN_STATE_SEATS); o += 1;
  dv.setUint32(o, t % 2 ** 32, true); o += 4;
  dv.setUint16(o, Math.floor(t / 2 ** 32), true); o += 2;
  dv.setUint8(o, resumeAt ? n | RESUME_BIT : n); o += 1;
  if (resumeAt) { dv.setFloat64(o, resumeAt, true); o += 8; }
  for (let i = 0; i < n; i++) {
    const p = players[i];
    dv.setUint8(o, p.seat ?? 255); o += 1;
    dv.setInt16(o, encodeStateCoord(p.x), true); o += 2;
    dv.setInt16(o, encodeStateCoord(p.y), true); o += 2;
    dv.setInt16(o, encodeStateCoord(p.z), true); o += 2;
    dv.setInt16(o, encodeStateAngle(p.yaw), true); o += 2;
    dv.setInt16(o, encodeStateAngle(p.pitch), true); o += 2;
    count(p.frags);
    count(p.deaths);
    count(p.invulnMs);
    count(p.ping);
  }
  return new Uint8Array(dv.buffer, 0, o);
}

type DecodedState = { t: number; resumeAt: number; players: BinStatePlayer[] };

function decodeStateSeats(dv: DataView, seats: ReadonlyMap<number, string>): DecodedState | null {
  const end = dv.byteLength;
  if (end < SEATS_HEADER) return null;
  const t = dv.getUint32(1, true) + dv.getUint16(5, true) * 2 ** 32;
  const head = dv.getUint8(7);
  let o = SEATS_HEADER;
  let resumeAt = 0;
  if (head & RESUME_BIT) {
    if (o + 8 > end) return null;
    resumeAt = dv.getFloat64(o, true); o += 8;
  }
  const count = (): number => {
    let value = 0;
    for (let shift = 0; shift < 21 && o < end; shift += 7) {
      const byte = dv.getUint8(o++);
      value |= (byte & 127) << shift;
      if (byte < 128) return value;
    }
    return -1;
  };
  const players: BinStatePlayer[] = [];
  for (let left = head & ~RESUME_BIT; left > 0; left--) {
    if (o + 1 + 5 * 2 > end) return null;
    const seat = dv.getUint8(o); o += 1;
    const x = decodeStateCoord(dv.getInt16(o, true)); o += 2;
    const y = decodeStateCoord(dv.getInt16(o, true)); o += 2;
    const z = decodeStateCoord(dv.getInt16(o, true)); o += 2;
    const yaw = decodeStateAngle(dv.getInt16(o, true)); o += 2;
    const pitch = decodeStateAngle(dv.getInt16(o, true)); o += 2;
    const frags = count(), deaths = count(), invulnMs = count(), ping = count();
    if (ping < 0) return null; // cut short
    const id = seats.get(seat);
    if (id !== undefined) players.push({ id, x, y, z, yaw, pitch, frags, deaths, invulnMs, ping });
  }
  return { t, resumeAt, players };
}

const NO_SEATS: ReadonlyMap<number, string> = new Map();

export function decodeState(dv: DataView, seats = NO_SEATS): DecodedState | null {
  if (dv.byteLength > 0 && dv.getUint8(0) === BIN_STATE_SEATS) return decodeStateSeats(dv, seats);
  if (dv.byteLength < STATE_HEADER) return null;
  const tag = dv.getUint8(0);
  const quantized = tag === BIN_STATE;
  if (!quantized && tag !== BIN_STATE_F32) return null;
  let o = 1;
  const t = dv.getFloat64(o, true); o += 8;
  const resumeAt = dv.getFloat64(o, true); o += 8;
  const count = dv.getUint8(o); o += 1;
  const players: BinStatePlayer[] = [];
  for (let i = 0; i < count; i++) {
    if (o + 1 > dv.byteLength) return null;
    const idLen = dv.getUint8(o); o += 1;
    // Bounds-check the WHOLE row before reading, so a
    // truncated / corrupt / fragmented-short frame returns null per this
    // function's contract instead of throwing a RangeError mid-decode.
    const hotFieldBytes = quantized ? 5 * 2 : 5 * 4;
    if (o + idLen + hotFieldBytes + 4 * 2 > dv.byteLength) return null;
    let id = '';
    for (let j = 0; j < idLen; j++) { id += String.fromCharCode(dv.getUint8(o)); o += 1; }
    const x = quantized ? decodeStateCoord(dv.getInt16(o, true)) : dv.getFloat32(o, true); o += quantized ? 2 : 4;
    const y = quantized ? decodeStateCoord(dv.getInt16(o, true)) : dv.getFloat32(o, true); o += quantized ? 2 : 4;
    const z = quantized ? decodeStateCoord(dv.getInt16(o, true)) : dv.getFloat32(o, true); o += quantized ? 2 : 4;
    const yaw = quantized ? decodeStateAngle(dv.getInt16(o, true)) : dv.getFloat32(o, true); o += quantized ? 2 : 4;
    const pitch = quantized ? decodeStateAngle(dv.getInt16(o, true)) : dv.getFloat32(o, true); o += quantized ? 2 : 4;
    const frags = dv.getUint16(o, true); o += 2;
    const deaths = dv.getUint16(o, true); o += 2;
    const invulnMs = dv.getUint16(o, true); o += 2;
    const ping = dv.getUint16(o, true); o += 2;
    players.push({ id, x, y, z, yaw, pitch, frags, deaths, invulnMs, ping });
  }
  return { t, resumeAt, players };
}

export function encodePos(x: number, y: number, z: number, yaw: number, pitch: number): Uint8Array<ArrayBuffer> {
  const dv = new DataView(new ArrayBuffer(POS_BYTES));
  dv.setUint8(0, BIN_POS);
  dv.setFloat32(1, x, true);
  dv.setFloat32(5, y, true);
  dv.setFloat32(9, z, true);
  dv.setFloat32(13, yaw, true);
  dv.setFloat32(17, pitch, true);
  return new Uint8Array(dv.buffer);
}

// The pose AND the client simulation tick it belongs to. The server stamps the
// sample on the sender's own sim timeline (tick × 1000/64 ms) instead of its
// arrival time, so frame-quantized sends, several ticks flushed in one frame,
// and network jitter no longer bend the motion other players see.
export function encodePosTick(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  tick: number,
  flags: number,
  stick?: StickSample | null,
): Uint8Array<ArrayBuffer> {
  const dv = new DataView(new ArrayBuffer(POS_TICK_BYTES + (stick ? STICK_BYTES : 0)));
  dv.setUint8(0, BIN_POS_TICK);
  dv.setFloat32(1, x, true);
  dv.setFloat32(5, y, true);
  dv.setFloat32(9, z, true);
  dv.setFloat32(13, yaw, true);
  dv.setFloat32(17, pitch, true);
  dv.setUint32(21, tick >>> 0, true);
  dv.setUint8(25, flags & 0xff);
  if (stick) {
    dv.setInt16(26, clampI16(Math.round(stick.x * 32767)), true);
    dv.setInt16(28, clampI16(Math.round(stick.y * 32767)), true);
    dv.setUint16(30, clampU16(Math.round(stick.took * 1e5)), true);
    dv.setUint8(32, Math.round(Math.min(1, Math.max(0, stick.zoom)) * 255));
    dv.setUint8(33, stick.level ? 1 : 0);
  }
  return new Uint8Array(dv.buffer);
}

export function decodePos(
  dv: DataView,
): { x: number; y: number; z: number; yaw: number; pitch: number; tick?: number; flags?: number; stick?: StickSample } | null {
  if (dv.byteLength < POS_BYTES) return null;
  const tag = dv.getUint8(0);
  if (tag === BIN_POS_TICK) {
    if (dv.byteLength < POS_TICK_BYTES) return null;
    return {
      x: dv.getFloat32(1, true),
      y: dv.getFloat32(5, true),
      z: dv.getFloat32(9, true),
      yaw: dv.getFloat32(13, true),
      pitch: dv.getFloat32(17, true),
      tick: dv.getUint32(21, true),
      flags: dv.getUint8(25),
      ...(dv.byteLength >= POS_TICK_BYTES + STICK_BYTES && {
        stick: {
          x: dv.getInt16(26, true) / 32767,
          y: dv.getInt16(28, true) / 32767,
          took: dv.getUint16(30, true) / 1e5,
          zoom: dv.getUint8(32) / 255,
          level: (dv.getUint8(33) & 1) === 1,
        },
      }),
    };
  }
  if (tag !== BIN_POS) return null;
  return {
    x: dv.getFloat32(1, true),
    y: dv.getFloat32(5, true),
    z: dv.getFloat32(9, true),
    yaw: dv.getFloat32(13, true),
    pitch: dv.getFloat32(17, true),
  };
}
