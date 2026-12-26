// Where the row stands on each map: flat floor ten metres wide, nothing pale or
// bright behind the heads. `at` is the floor under the camera, `yaw` where it
// looks; the row is 7.7 m in front. Found with a search over the map's boxes,
// then picked by eye.
export type RowSpot = {
  at: readonly [number, number, number];
  yaw: number; // radians, 0 looks along -z
  exposure?: number; // of the whole picture
  key?: readonly [number, number, number]; // the main light, from the middle of the row: right, up, toward the camera
};

const deg = (d: number) => (d * Math.PI) / 180;

export const SPOTS: Readonly<Record<string, RowSpot>> = {
  backrooms: { at: [-24, 8.2, -9], yaw: deg(210), exposure: 0.6 }, // lamps, a missing tile, the sofa
  causeway: { at: [17, 0, -21], yaw: deg(255) }, // cyan stairs, dark walls
  containeryard: { at: [15, 0, -6], yaw: deg(0) }, // containers under a dark sky
  deepend: { at: [-10, 6, -6], yaw: deg(90), exposure: 0.6 }, // before the wooden stands, the pool's edge in front
  derrick: { at: [12, 0, -26], yaw: deg(225) }, // the big tanks
  library: { at: [-9.3, 0, -9.3], yaw: deg(225), exposure: 0.8 }, // the foot of the clock tower
  lounge: { at: [1, 0, -3], yaw: deg(60) }, // the bookshelf and the teal sofa
  nuketown: { at: [12.6, 0, 0.4], yaw: deg(90) }, // the house and the bus
  reactor: { at: [8, 0, -24], yaw: deg(105) }, // looking into the lit hall
};
