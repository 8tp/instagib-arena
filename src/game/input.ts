import {
  DEFAULT_KEYBINDS,
  DEFAULT_RAW_INPUT,
  DEFAULT_SENSITIVITY,
  DEFAULT_VERT_SCALE,
  M_YAW_DEG,
  MAX_LOOK_DELTA_DEG,
  type KeybindAction,
} from './constants';
import type { Near } from '../pad/assist';
import { padNow, type PadAct, type PadGame } from '../pad/now';
import { byPad } from '../pad/touch';
import { AimWatch } from './aim-kind';
import { keptFresh, mouseKept } from './kept-mouse';
import type { InputState } from './types';

const MAX_LOOK_DELTA_RAD = (MAX_LOOK_DELTA_DEG * Math.PI) / 180;

// OS-adjusted Chrome/Edge report movementX/Y in PHYSICAL pixels (scale with
// devicePixelRatio / browser zoom); Firefox reports CSS pixels already. We
// divide by DPR only on OS-adjusted Chromium so the same hand motion = same
// rotation on a 1080p and a 4K/retina display. (W3C pointerlock issue #42.)
// RAW (unadjustedMovement) deltas are device counts, NOT pixels — they are
// DPR-independent — so they must NOT be divided; see normMovement.
const IS_CHROMIUM =
  typeof navigator !== 'undefined' &&
  (((navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } })
    .userAgentData?.brands?.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand)) ??
    false) ||
    (/Chrome\//.test(navigator.userAgent) && !/Firefox/.test(navigator.userAgent)));

// Look motion (radians) from the last drained frame to the instant of a press.
export type LookMark = { yaw: number; pitch: number };

export class InputManager implements PadGame {
  private state: InputState = {
    forward: false,
    back: false,
    left: false,
    right: false,
    jump: false,
    jumpPressed: false,
    dash: false,
    dashPressed: false,
    boost: false,
    boostPressed: false,
    fire: false,
    firePressed: false,
    zoom: false,
    scoreboard: false,
    chatPressed: false,
    yawDelta: 0,
    pitchDelta: 0,
  };
  // Multiplier on look sensitivity — Game sets this to currentFov/baseFov while
  // zoomed so aiming feel stays proportional as the FOV narrows.
  lookScale = 1;
  zoomT = 0; // how far in the zoom is, for a stick
  // Press edges, latched when the event arrives and held until a sim tick reads
  // them. Comparing held state tick to tick lost every press + release that fit
  // between two ticks: a trackpad tap, or any quick click on a slow frame.
  private pressed = { jump: false, dash: false, boost: false, fire: false };
  private accumYaw = 0;
  private accumPitch = 0;
  // The look motion already accumulated when fire / boost was pressed, so the
  // shot leaves along the aim the player clicked on, not the one a frame later.
  private fireLook: LookMark | null = null;
  private boostLook: LookMark | null = null;
  // Somebody plays: the browser gave us the mouse, or they have a pad in their hands and
  // need none. Everybody who asks "is this player playing?" is told this one answer.
  private locked = false;
  private caught = false; // … the mouse
  private byPad = false; // … the pad
  readonly aim = new AimWatch(padNow.on ? 'pad' : 'keys'); // which of them turns the view
  private freed = false; // by us, not by Esc or another window
  pitch = 0; // the view's, for a pad's "look level"; Game keeps these two
  list = false;
  act: (what: PadAct) => void = () => {};
  near: () => Near | null = () => null; // who a pad's help is about
  // While the chat composer is open, every game input (keys, look, fire) is
  // ignored so typing doesn't drive the player — keystrokes go to the focused
  // chat input instead. The chat key edge is latched separately.
  private chatting = false;
  private chatQueued = false;
  // Source/CS2 sensitivity number (deg/count = sens · M_YAW_DEG).
  sensitivity = DEFAULT_SENSITIVITY;
  vertScale = DEFAULT_VERT_SCALE;
  wantRawInput = DEFAULT_RAW_INPUT;
  rawInputActive = false;
  private rawInputSupported: boolean | undefined = undefined;
  private byEvent = false; // an older browser: only an event says that it was refused
  private justLocked = false;
  private handed = false; // from the last match's canvas, not caught anew
  // KeyboardEvent.code / 'Mouse<button>' → action, rebuilt by setBindings().
  private codeToAction = new Map<string, KeybindAction>(
    (Object.entries(DEFAULT_KEYBINDS) as [KeybindAction, string][]).filter(([, code]) => code).map(([a, code]) => [code, a]),
  );

  constructor(
    private canvas: HTMLCanvasElement,
    private onLockChange: (locked: boolean) => void,
    private onLockError: () => void = () => {},
  ) {
    this.attach();
  }

  // Radians of yaw per (DPR-normalized) movement unit.
  private get radPerCount(): number {
    return this.sensitivity * M_YAW_DEG * (Math.PI / 180);
  }

  // Pointer lock with raw, OS-acceleration-free input when available, falling
  // back to plain lock if the platform rejects unadjustedMovement.
  requestLock() {
    // Already captured: asking again makes Chromium announce the lock a second
    // time, and the first movement after an announcement is thrown away. Every
    // shot and boost is a click on the canvas, so that cost aim on each one.
    if (document.pointerLockElement === this.canvas) return;
    if (byPad()) {
      this.byPad = true;
      this.tell();
      return;
    }
    if (!this.canvas.requestPointerLock) return; // an iPhone: the menu stays until a controller is back
    this.handed = mouseKept() && !keptFresh();
    if (!this.wantRawInput || this.rawInputSupported === false) return this.lockPlain();
    const req = this.ask({ unadjustedMovement: true });
    if (!req) {
      // Older browsers: the options overload returns undefined, not a promise.
      this.rawInputSupported = false;
      this.lockPlain();
      return;
    }
    req
      .then(() => {
        this.rawInputSupported = true;
        this.rawInputActive = true;
        if (!this.caught) this.onLock(); // a change of the mode alone is not announced
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotSupportedError') {
          this.rawInputSupported = false;
          this.lockPlain();
        } else {
          // No user gesture, security error, or unsupported environment — tell
          // the client so it can prompt instead of leaving a dimmed screen (#14).
          this.onLockError();
        }
      });
  }

  private lockPlain() {
    this.rawInputActive = false;
    this.ask()?.catch(() => this.onLockError());
  }

  // Where the browser answers with a promise, that is the answer. Its error event says the
  // same again, and Safari's also comes for the raw try, with the mouse caught by the plain one.
  private ask(how?: { unadjustedMovement: boolean }) {
    const answer = this.canvas.requestPointerLock(how) as Promise<void> | undefined;
    this.byEvent = !answer;
    return answer;
  }

  setSensitivity(s: number) {
    this.sensitivity = Math.max(0.01, s);
  }

  // Below 0: mouse forward looks down.
  setVertScale(v: number) {
    this.vertScale = Math.sign(v) * Math.max(0.05, Math.abs(v));
  }

  setRawInput(on: boolean) {
    this.wantRawInput = on;
    // Re-learn support next request (so toggling on after a fallback retries).
    if (on) this.rawInputSupported = undefined;
  }

  private normMovement(raw: number): number {
    // Raw (unadjustedMovement) deltas are already device counts and DPR-
    // independent — dividing them would shrink sensitivity by the DPR factor on
    // HiDPI/retina and throw cm/360 off by that same factor. Only DPR-normalize
    // OS-adjusted Chromium movement, which is reported in physical pixels.
    if (!IS_CHROMIUM || this.rawInputActive) return raw;
    const dpr = window.devicePixelRatio || 1;
    return raw / dpr;
  }

  get scoreboardHeld(): boolean {
    return this.state.scoreboard;
  }

  // Drain the accumulated look delta. Called once per RENDERED frame (not the
  // fixed sim step) so camera rotation is as smooth as the display refresh —
  // critical for flick aim on 144Hz+ monitors. See Game.applyLook().
  // `fire` / `boost`: where in that motion the button was pressed, if it was.
  consumeLook(): { yawDelta: number; pitchDelta: number; fire: LookMark | null; boost: LookMark | null } {
    const look = { yawDelta: this.accumYaw, pitchDelta: this.accumPitch, fire: this.fireLook, boost: this.boostLook };
    this.fireLook = null;
    this.boostLook = null;
    this.accumYaw = 0;
    this.accumPitch = 0;
    return look;
  }

  consume(): InputState {
    const s = { ...this.state };
    // Look is drained separately per render frame via consumeLook(); the fixed
    // sim step only consumes movement + button edges, so zero these here.
    s.yawDelta = 0;
    s.pitchDelta = 0;
    s.jumpPressed = this.pressed.jump;
    s.dashPressed = this.pressed.dash;
    s.boostPressed = this.pressed.boost;
    s.firePressed = this.pressed.fire;
    this.clearPresses();
    s.chatPressed = this.chatQueued; // one-shot: the chat key was tapped this frame
    this.chatQueued = false;
    return s;
  }

  private clearPresses() {
    this.pressed.jump = this.pressed.dash = this.pressed.boost = this.pressed.fire = false;
  }

  // A button / key went down or up. Every "down" is a press, even if the last
  // "up" never reached us; key repeat only says it is still held.
  private hold(action: 'jump' | 'dash' | 'boost' | 'fire', down: boolean, repeat = false) {
    if (down && !repeat) {
      this.pressed[action] = true;
      const mark = { yaw: this.accumYaw, pitch: this.accumPitch };
      if (action === 'fire') this.fireLook = mark;
      else if (action === 'boost') this.boostLook = mark;
    }
    this.state[action] = down;
  }

  // Toggle chat-typing mode: the game ignores all input while on (and held keys
  // are cleared so movement doesn't stick), so keystrokes land in the chat box.
  setChatting(on: boolean) {
    this.chatting = on;
    padNow.playing = this.locked && !on;
    if (on) this.clearKeys();
  }

  detach() {
    window.removeEventListener('keydown', this.onKeydown);
    window.removeEventListener('keyup', this.onKeyup);
    window.removeEventListener('mousemove', this.onMousemove);
    window.removeEventListener('mousedown', this.onMousedown);
    window.removeEventListener('mouseup', this.onMouseup);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    padNow.playing = false;
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('pointerlockerror', this.onLockErrorEvent);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  private attach() {
    window.addEventListener('keydown', this.onKeydown);
    window.addEventListener('keyup', this.onKeyup);
    window.addEventListener('mousemove', this.onMousemove);
    window.addEventListener('mousedown', this.onMousedown);
    window.addEventListener('mouseup', this.onMouseup);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('pointerlockerror', this.onLockErrorEvent);
  }

  private onLockErrorEvent = () => {
    if (this.byEvent) this.onLockError();
  };

  setBindings(binds: Record<KeybindAction, string>) {
    const map = new Map<string, KeybindAction>();
    (Object.entries(binds) as [KeybindAction, string][]).forEach(([action, code]) => {
      if (code) map.set(code, action);
    });
    this.codeToAction = map;
  }

  private onKeydown = (e: KeyboardEvent) => this.onDown(e, e.code, e.repeat);
  private onKeyup = (e: KeyboardEvent) => this.onUp(e, e.code);

  private onDown(e: Event, code: string, repeat = false) {
    if (e.isTrusted) this.aim.other(performance.now()); // a pad presses keys too (pad/keys.ts)
    // While typing in chat, the game ignores everything — keystrokes belong to
    // the chat input. (The composer itself handles Enter/Esc.)
    if (this.chatting) return;
    if (code === 'Escape' && this.byPad && !this.caught && !e.defaultPrevented) return this.free(); // no browser does it for a pad
    const action = this.codeToAction.get(code);
    if (!action) return;
    // Scoreboard works regardless of lock (and always preventDefault so the
    // default Tab key never shifts focus); movement keys only while playing.
    if (action === 'scoreboard') {
      // In the pause menu and on the results Tab goes from button to button.
      if (!this.locked && document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      this.state.scoreboard = true;
      return;
    }
    if (!this.locked) return;
    e.preventDefault();
    // Chat is an edge, not a held state — latch it for the next consume() and
    // don't let the key fall through to a movement action.
    if (action === 'chat') this.chatQueued = true;
    else this.applyAction(action, true, repeat);
  }

  private onUp(e: Event, code: string) {
    if (this.chatting) return;
    const action = this.codeToAction.get(code);
    if (!action) return;
    if (action === 'scoreboard') {
      e.preventDefault();
      this.state.scoreboard = false;
    } else if (action !== 'chat') this.applyAction(action, false);
  }

  // ── A pad ──
  // Asked right before the frame's look goes out, and then only while somebody plays.
  readPad(dt: number) {
    if (this.locked && !this.chatting) padNow.hands?.read(this, dt);
  }
  get zoomed(): boolean {
    return this.state.zoom;
  }
  turn(yaw: number, pitch: number) {
    this.aim.pad(performance.now());
    this.accumYaw += yaw;
    this.accumPitch += pitch;
  }
  walk(x: number, y: number) {
    this.state.moveX = x;
    this.state.moveY = y;
  }
  press(action: KeybindAction, down: boolean) {
    this.applyAction(action, down);
  }
  // Whoever plays stops: the mouse is theirs again, and the menu has the pad.
  free() {
    const { byPad } = this;
    this.byPad = false;
    if (document.pointerLockElement) {
      this.freed = this.caught;
      document.exitPointerLock();
    } else if (byPad) this.tell();
  }
  private tell() {
    this.locked = padNow.playing = this.caught || this.byPad;
    this.onLockChange(this.locked);
    if (!this.locked) this.clearKeys();
  }

  private applyAction(action: KeybindAction, down: boolean, repeat = false) {
    switch (action) {
      case 'forward': this.state.forward = down; break;
      case 'back': this.state.back = down; break;
      case 'left': this.state.left = down; break;
      case 'right': this.state.right = down; break;
      case 'jump': this.hold('jump', down, repeat); break;
      case 'dash': this.hold('dash', down, repeat); break;
      case 'zoom': this.state.zoom = down; break;
      case 'scoreboard': this.state.scoreboard = down; break;
      case 'fire':
      case 'fireAlt': this.hold('fire', down, repeat); break;
      case 'boost':
      case 'boostAlt': this.hold('boost', down, repeat); break;
    }
  }

  private onMousemove = (e: MouseEvent) => {
    // A shaking table is no mouse that aims: pad/layer.ts says when it takes over.
    if (!this.locked || this.chatting || padNow.on) return;
    // Some browsers emit one large spurious delta on the first event after
    // lock (cursor-warp leftover) — drop it.
    if (this.justLocked) {
      this.justLocked = false;
      return;
    }
    const mx = this.normMovement(e.movementX);
    const my = this.normMovement(e.movementY);
    const r = this.radPerCount * this.lookScale;
    const dyaw = mx * r;
    const dpitch = my * r * this.vertScale;
    // Per-event glitch guard on the resulting ROTATION (sensitivity-independent):
    // drop NaN/Infinity and impossible cursor-warp/driver spikes, but never a
    // real flick — even a low-sens one coalesced into a single event.
    if (!Number.isFinite(dyaw) || !Number.isFinite(dpitch)) return;
    if (Math.abs(dyaw) > MAX_LOOK_DELTA_RAD || Math.abs(dpitch) > MAX_LOOK_DELTA_RAD) return;
    this.accumYaw += dyaw;
    this.accumPitch += dpitch;
    this.aim.mouse(performance.now());
  };

  private onMousedown = (e: MouseEvent) => {
    if (this.locked) this.onDown(e, `Mouse${e.button}`);
  };

  private onMouseup = (e: MouseEvent) => {
    // The side buttons would otherwise page the browser back out of the match.
    if (this.locked && e.button > 2) e.preventDefault();
    this.onUp(e, `Mouse${e.button}`);
  };

  // Suppress the browser context menu so RMB is a clean game input.
  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onBlur = () => {
    this.clearKeys();
    // A mouse is freed by the browser when they go somewhere else; a pad isn't.
    if (this.byPad) window.setTimeout(() => { if (this.byPad && !document.hasFocus()) this.free(); }, 250);
  };

  // Dev photo mode: behave as if the pointer were locked without a real lock
  // (automation can't grant one). Look deltas then come from setPlayerView().
  forceLocked() {
    this.locked = padNow.playing = true;
    this.justLocked = true;
    this.onLockChange(true);
  }

  private onLock = () => {
    const was = this.caught;
    this.caught = document.pointerLockElement === this.canvas;
    if (this.caught && !was) this.justLocked = !this.handed; // drop the first post-lock delta
    // Losing the mouse is the pause menu, but not for somebody with a pad in their hands.
    if (!this.caught && (was || !padNow.on)) this.byPad = padNow.on && !this.freed;
    this.freed = false;
    this.tell();
  };

  private clearKeys() {
    this.state.forward = false;
    this.state.back = false;
    this.state.left = false;
    this.state.right = false;
    this.state.jump = false;
    this.state.dash = false;
    this.state.boost = false;
    this.state.fire = false;
    this.state.zoom = false;
    this.state.scoreboard = false; // a pad's buttons belong to the menu now: nobody would let go of it
    this.state.moveX = this.state.moveY = 0;
    this.clearPresses();
    this.fireLook = null;
    this.boostLook = null;
    this.accumYaw = 0;
    this.accumPitch = 0;
  }
}
