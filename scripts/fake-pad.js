// A controller made of code, for tests and for filming. Put it into the page before the
// page's own scripts run (Playwright: context.addInitScript({ path: 'scripts/fake-pad.js' })),
// or paste it into the browser's console. Then `fakePad` is the controller in your hands:
//   await fakePad.tap('a')            press and let go
//   fakePad.hold('rt'); .let('rt')    keep one down
//   fakePad.stick('left', 0, -1)      up; ('right', 1, 0) looks right
//   await fakePad.sweep('right', 0.4, 0, 1200)   a soft move that starts and ends slowly
//   fakePad.plug('playstation'); fakePad.unplug()
//   fakePad.plug('switch2')           in the raw order Chrome gives it; 'elite' as on Windows, with p1 to p4
//   fakePad.shakes                    every vibration the game asked for
(() => {
  const NAMES = {
    xbox: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    playstation: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    nintendo: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
    edge: 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)',
    elite: 'Xbox Elite Wireless Controller Series 2 (STANDARD GAMEPAD Vendor: 045e Product: 0b00)',
    switch2: 'Switch 2 Pro Controller (Vendor: 057e Product: 2069)',
    other: 'Generic USB Joystick (STANDARD GAMEPAD Vendor: 0079 Product: 0006)',
  };
  const ORDER = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home', 'touch'];
  const RAW = {
    elite: [...ORDER.slice(0, 17), 'p1', 'p2', 'p3', 'p4'],
    switch2: ['a', 'b', 'x', 'y', 'rb', 'rt', 'menu', 'rs', 'down', 'right', 'left', 'up', 'lb', 'lt', 'view', 'ls', 'home', 'touch', 'p2', 'p1', 'p3'],
  };
  const REST = [0, 0.105, 0, 0.075, 0, 0]; // a Switch 2's sticks aren't in the middle, and up is more
  const slots = [null, null, null, null];
  const shakes = [];
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const make = (index, family) => {
    const id = NAMES[family] || family;
    const order = RAW[family] || ORDER;
    const buttons = order.map(() => ({ pressed: false, touched: false, value: 0 }));
    return {
      id, index, connected: true, mapping: family === 'switch2' ? '' : 'standard', timestamp: performance.now(), axes: family === 'switch2' ? [...REST] : [0, 0, 0, 0], buttons, order,
      vibrationActuator: { playEffect: (kind, how) => { shakes.push({ at: performance.now(), kind, ...how }); return Promise.resolve('complete'); }, reset: () => Promise.resolve('complete') },
    };
  };
  const tell = (name, pad) => {
    const e = new Event(name);
    Object.defineProperty(e, 'gamepad', { value: pad });
    window.dispatchEvent(e);
  };
  let cur = 0;
  const pad = () => slots[cur];
  const set = (name, value) => {
    const b = pad().buttons[pad().order.indexOf(name)];
    b.value = value;
    b.pressed = b.touched = value > 0.1;
    pad().timestamp = performance.now();
  };
  const fake = {
    shakes,
    plug(family = 'xbox', index = 0) {
      slots[index] = make(index, family);
      cur = index;
      tell('gamepadconnected', slots[index]);
    },
    unplug(index = cur) {
      const was = slots[index];
      slots[index] = null;
      was.connected = false;
      tell('gamepaddisconnected', was);
    },
    pick(index) { cur = index; }, // which of several the next calls are for
    hold(name, value = 1) { set(name, value); },
    let(name) { set(name, 0); },
    stick(side, x, y) {
      const at = side === 'left' ? 0 : 2;
      if (!pad().mapping) {
        const [h, v] = side === 'left' ? [0, 1] : [3, 5];
        pad().axes[h] = REST[h] + x * 0.8;
        pad().axes[v] = REST[v] - y * 0.8;
      } else {
        pad().axes[at] = x;
        pad().axes[at + 1] = y;
      }
      pad().timestamp = performance.now();
    },
    async tap(name, ms = 70) {
      set(name, 1);
      await wait(ms);
      set(name, 0);
      await wait(60);
    },
    async sweep(side, x, y, ms) {
      const from = performance.now();
      for (let t = 0; t < 1; t = Math.min(1, (performance.now() - from) / ms)) {
        const much = Math.sin(Math.PI * t) ** 2;
        fake.stick(side, x * much, y * much);
        await new Promise((next) => requestAnimationFrame(next));
      }
      fake.stick(side, 0, 0);
    },
  };
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => slots });
  window.fakePad = fake;
})();
