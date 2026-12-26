// ?uilab=padview: what the browser says about a controller, and what the game makes of it.
// For finding out why one doesn't work: press everything once, turn both sticks, "Copy".
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Page, Slab } from '../../kit';
import { padWord } from '../../pad/glyphs';
import { hidOf, type HidDevice } from '../../pad/gyro/hid';
import { idOf } from '../../pad/families';
import { onPad, padNow } from '../../pad/now';
import { PadKey } from '../../pad/PadKey';
import { fill, reading } from '../../pad/read';
import { BUTTONS, type PadButton } from '../../pad/settings';
import { askUsb, onUsb, usbLog, usbNow, usbOf } from '../../pad/usb';
import './padview.css';

// All a pad did since it came: which button gave what, and how far each axis went.
type Seen = { name: string; ends: [number, number][]; gave: Map<number, PadButton | '-'>; times: number[]; stamp: number };
const seen = new Map<number, Seen>();
const out = reading();
const list = (): Gamepad[] => (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g?.connected);

function look(): void {
  for (const gp of list()) {
    let s = seen.get(gp.index);
    if (s?.name !== gp.id) seen.set(gp.index, (s = { name: gp.id, ends: gp.axes.map((v) => [v, v]), gave: new Map(), times: [], stamp: 0 }));
    gp.axes.forEach((v, i) => { s.ends[i] = [Math.min(v, s.ends[i]?.[0] ?? v), Math.max(v, s.ends[i]?.[1] ?? v)]; });
    if (gp.timestamp !== s.stamp) {
      s.stamp = gp.timestamp;
      s.times.push(performance.now());
      while (s.times[0] < performance.now() - 1000) s.times.shift();
    }
    const on = gp.buttons.flatMap((b, i) => (b.pressed || b.value > 0.5 ? [i] : []));
    if (on.length !== 1) continue; // only one at a time says which is which
    fill(out, gp, { seen: 3 }, idOf(gp.id));
    const b = BUTTONS.filter((_, i) => out.values[i] > 0.4);
    if (b.length === 1 || !s.gave.has(on[0])) s.gave.set(on[0], b.length === 1 ? b[0] : '-');
  }
}

// The controller's own bytes, straight from the cable or over the air.
type Bytes = { device: HidDevice; id: number; data: Uint8Array; moved: number[]; times: number[] };
let bytes: Bytes | null = null;
let why = '';
async function listen(gp: Gamepad | undefined): Promise<void> {
  const hid = hidOf();
  if (!hid) return;
  try {
    const { vendor, product } = idOf(gp?.id ?? '');
    const [device] = await hid.requestDevice({ filters: vendor ? [{ vendorId: vendor, productId: product }] : [{ vendorId: 0x057e }, { vendorId: 0x054c }, { vendorId: 0x045e }] });
    if (!device) return;
    if (!device.opened) await device.open();
    const b: Bytes = { device, id: 0, data: new Uint8Array(0), moved: [], times: [] };
    device.addEventListener('inputreport', (e) => {
      const { reportId, data } = e as Event & { reportId: number; data: DataView };
      const now = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
      const at = performance.now();
      if (reportId !== b.id || now.length !== b.data.length) b.moved = Array.from(now, () => 0);
      else now.forEach((v, i) => { if (v !== b.data[i]) b.moved[i] = at; });
      b.id = reportId;
      b.data = now;
      b.times.push(at);
      while (b.times[0] < at - 1000) b.times.shift();
    });
    bytes = b;
    why = '';
    if (device.vendorId === 0x054c) await device.receiveFeatureReport(0x05).catch(() => null); // over Bluetooth: its long report
  } catch (e) {
    why = `${(e as Error).name}: ${(e as Error).message}`;
  }
}

const browser = (): string => {
  const { userAgentData: d } = navigator as unknown as { userAgentData?: { platform: string; brands: { brand: string; version: string }[] } };
  return d ? `${d.brands.filter((b) => !/not/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(', ')}, ${d.platform}` : navigator.userAgent;
};
const hexes = (n: number): string => n.toString(16).padStart(2, '0');
const four = (n: number): string => n.toString(16).padStart(4, '0');
const all = () => ({
  browser: browser(), hid: !!hidOf(), usb: usbOf() ? usbNow() : 'none', page: location.host,
  pads: list().map((gp) => {
    const s = seen.get(gp.index);
    const { vendor, product, family, model } = idOf(gp.id);
    return {
      name: gp.id, vendor: four(vendor), product: four(product), mapping: gp.mapping, family, model, reports: s?.times.length,
      axes: gp.axes.map((v, i) => [v, ...(s?.ends[i] ?? [])].map((x) => +x.toFixed(3))), buttons: gp.buttons.map((b) => +b.value.toFixed(2)),
      gave: Object.fromEntries(s?.gave ?? []), vibration: !!gp.vibrationActuator,
    };
  }),
  greeting: usbLog,
  bytes: bytes && { product: four(bytes.device.productId), report: bytes.id, a_second: bytes.times.length, data: Array.from(bytes.data, hexes).join(' ') },
  why,
});

export default function PadView() {
  const [, draw] = useState(0);
  const [copied, setCopied] = useState(false);
  const usb = useSyncExternalStore(onUsb, usbNow);
  useSyncExternalStore(onPad, () => padNow.rev);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const read = window.setInterval(look, 4);
    const show = window.setInterval(() => draw((n) => n + 1), 60);
    // Pressing something here is only looked at: the menu doesn't take it.
    const hold = window.setInterval(() => padNow.tools?.ask(() => undefined), 20);
    return () => {
      for (const id of [read, show, hold]) window.clearInterval(id);
      padNow.tools?.ask(null);
    };
  }, []);
  const pads = list();
  const now = performance.now();
  return (
    <Page title='What does the game see?' className='pv'
      right={(
        <span className='pv-do'>
          {usbOf() && <Slab busy={usb === 'opens'} onClick={() => void askUsb()}>Connect a Switch 2 Pro</Slab>}
          {hidOf() && <Slab onClick={() => void listen(pads[0])}>Raw bytes</Slab>}
          <Slab tone='yellow' sym={copied ? 'check' : undefined} onClick={() => void navigator.clipboard.writeText(JSON.stringify(all(), null, 1)).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); })}>{copied ? 'Copied' : 'Copy all of it'}</Slab>
        </span>
      )}>
      <div ref={root} className='k-body pv-body'>
        <p className='pv-line'>{browser()} · WebHID {hidOf() ? 'yes' : 'no'} · WebUSB {usbOf() ? usb : 'no'}</p>
        {!pads.length && <p className='pv-none'>Press any button on the controller. Then press every button once, one at a time, and turn both sticks all the way round.</p>}
        {pads.map((gp) => {
          const id = idOf(gp.id);
          const s = seen.get(gp.index);
          fill(out, gp, { seen: 3 }, id);
          return (
            <section key={gp.index} className='pv-pad'>
              <h2>{gp.id}</h2>
              <p className='pv-line'>
                vendor <b>{four(id.vendor)}</b> · product <b>{four(id.product)}</b> · mapping <b>{gp.mapping || 'none'}</b> · taken for <b>{id.model || id.family}</b> · {gp.buttons.length} buttons · {gp.axes.length} axes · <b>{s?.times.length ?? 0}</b> reports a second{gp.vibrationActuator ? '' : ' · no vibration'}
              </p>
              <div className='pv-two'>
                <ol className='pv-buttons' start={0}>
                  {gp.buttons.map((b, i) => {
                    const gave = s?.gave.get(i);
                    return (
                      <li key={i} data-on={b.pressed || b.value > 0.1 || undefined} data-seen={gave ? '' : undefined}>
                        <i>{i}</i><b>{b.value === 0 || b.value === 1 ? b.value : b.value.toFixed(2)}</b>
                        {gave && gave !== '-' ? <><PadKey family={id.family} b={gave} /><span>{padWord(id.family, gave)}</span></> : <span>{gave ? 'nothing' : ''}</span>}
                      </li>
                    );
                  })}
                </ol>
                <div>
                  <ol className='pv-axes'>
                    {gp.axes.map((v, i) => {
                      const [a, b] = s?.ends[i] ?? [v, v];
                      return (
                        <li key={i}>
                          <i>{i}</i>
                          <span className='pv-track'><u style={{ left: `${(a + 1) * 50}%`, width: `${(b - a) * 50}%` }} /><em style={{ left: `${(v + 1) * 50}%` }} /></span>
                          <b>{v.toFixed(3)}</b><small>{a.toFixed(2)} to {b.toFixed(2)}</small>
                        </li>
                      );
                    })}
                  </ol>
                  <div className='pv-sticks'>
                    {[0, 2].map((k) => (
                      <svg key={k} viewBox='-1.1 -1.1 2.2 2.2' role='img' aria-label={k ? 'Right stick' : 'Left stick'}>
                        <circle r='1' /><path d='M-1 0H1M0-1V1' /><circle className='is-dot' cx={out.axes[k]} cy={out.axes[k + 1]} r='.12' />
                      </svg>
                    ))}
                    <p>What the game makes of both sticks. Up has to be up.</p>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
        {(bytes || why) && (
          <p className='pv-bytes'>
            {bytes && <><b>report {hexes(bytes.id)}, {bytes.data.length} bytes, {bytes.times.length} a second</b>{Array.from(bytes.data, (v, i) => <i key={i} data-on={now - bytes!.moved[i] < 400 || undefined}>{hexes(v)}</i>)}</>}
            {why}
          </p>
        )}
        {usbLog.length > 0 && <pre className='pv-log'>{usbLog.slice(-14).join('\n')}</pre>}
      </div>
    </Page>
  );
}
