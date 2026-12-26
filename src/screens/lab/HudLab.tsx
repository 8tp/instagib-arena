// ?uilab=hud: the HUD over a still of a match, with made-up kills.
// &behind=lounge|cause &teams &badges=low|off &calm &low &last &lead &still &overtime [&behindthem]
// window.__hud.kill('double'|'quad'|'penta'|'head'|'plain'|'spree') sets one off,
// __hud.shoot() and __hud.dash() the rings; without &still it plays by itself.
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import type { KillLine } from '../../juice/hud/KillLines';
import type { BadgePlace, JuiceMode, KillBeat, MatchJuice, MatchState } from '../../juice/hud/match-juice';
import { prepareMatchJuice } from '../../juice/hud/sprites';
import { slabColor } from '../look';
import { usePicture } from '../pictures';
import { Hud } from '../match/Hud';
import { overtimeNote } from '../match/match-data';
import { drawNameTag, TEAM_WORDS } from '../match/name-tag';
import { StageView } from '../StageView';
import cause from './match/cause.webp';
import street from './match/hud.webp';
import lounge from './match/lounge.webp';
import { nameFace, useNameFaces } from './name-face';
import { LOOKS, YOU } from './sample';

const k10 = { why: 'kill', xp: 10 };
const BEATS: Record<string, KillBeat> = {
  plain: { xp: [k10] },
  head: { xp: [k10, { why: 'headshot', xp: 10 }] },
  double: { xp: [k10, { why: 'headshot', xp: 10 }, { why: 'double-kill', xp: 5 }] },
  quad: { xp: [k10, { why: 'ultra-kill', xp: 20 }] },
  penta: { xp: [k10, { why: 'monster-kill', xp: 30 }], medals: ['mid-air'] },
  spree: { xp: [k10, { why: 'double-kill', xp: 5 }, { why: 'killing-spree', xp: 5 }] },
};
const FONT: Record<string, string> = { mossy: 'block', Juniper: 'script', 'Ozzy B': 'serif', plumtree: 'round', biscuit: 'round', dot: 'pixel', Kettle: 'wide' };
const face = (n: string) => String(nameFace(FONT[n]).fontFamily ?? 'var(--k-font)');
// Where players stand in the three stills (1440x810), and what they are called.
const TAGS: Record<string, [string, number, number, string, string?][]> = {
  hud: [['Juniper', 412, 398, '#cb6a80'], ['Ozzy B', 885, 398, '#a384c4', '#c79bff'], ['plumtree', 1106, 330, '#5a86b0']],
  lounge: [['Ozzy B', 474, 340, '#a384c4', '#c79bff'], ['plumtree', 1054, 312, '#5a86b0']],
  cause: [['Ozzy B', 432, 372, '#a384c4', '#c79bff'], ['plumtree', 1036, 338, '#5a86b0']],
};

// Your team is red here.
const OURS = new Set(['biscuit', 'plumtree']);
const sideOf = (n: string) => ({ color: TEAM_WORDS[OURS.has(n) ? 0 : 1], ours: OURS.has(n) && n !== 'biscuit' });

function Tag({ name, x, y, color, ink, ours }: { name: string; x: number; y: number; color: string; ink?: string; ours?: boolean }) {
  const at = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => {
      const css = getComputedStyle(document.querySelector('.k') ?? document.body);
      const c = drawNameTag(name, { font: face(name).replace('var(--k-font)', css.getPropertyValue('--k-font')), color: ink, pointer: color, ours });
      const h = 38 * window.innerHeight / 810;
      c.style.cssText = `height:${h}px;display:block`;
      at.current?.replaceChildren(c);
    }, 500);
    return () => window.clearTimeout(t);
  }, [name, color, ink, ours]);
  return <span ref={at} style={{ position: 'absolute', left: `${x / 14.4}%`, top: `${y / 8.1}%`, transform: 'translate(-50%,-100%)' }} />;
}

export default function HudLab() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  useNameFaces();
  const juice = useRef<MatchJuice | null>(null);
  const [n, setN] = useState({ rail: 0, dash: 0, hit: 0 });
  const [kills, setKills] = useState(17);
  const [lines, setLines] = useState<readonly KillLine[]>([]);
  const mossy = usePicture({ kind: 'bust', look: LOOKS.mossy });
  const mode: JuiceMode = q.has('calm') ? 'calm' : q.has('low') ? 'low' : 'full';
  const map = q.get('behind') ?? 'hud';

  useEffect(() => {
    document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(YOU.color));
    let id = 0;
    const line = (by: string, to: string, more: Partial<KillLine> = {}) => setLines((l) => [{ id: ++id, by, to, byFont: face(by), toFont: face(to), ...(q.has('teams') && { bySide: sideOf(by), toSide: sideOf(to) }), ...more }, ...l].slice(0, 5));
    const shoot = () => setN((s) => ({ ...s, rail: s.rail + 1 }));
    const kill = (what: string) => {
      shoot();
      setN((s) => ({ ...s, hit: s.hit + 1 }));
      setKills((k) => k + 1);
      line('biscuit', 'Kettle', { mine: true, head: what === 'head' || what === 'double' });
      const paid = q.get('event');
      juice.current?.kill({ ...(BEATS[what] ?? BEATS.plain), ...(paid && { twice: { xp: paid !== 'coins', coins: paid !== 'xp' } }) });
    };
    const api = { kill, shoot, dash: () => setN((s) => ({ ...s, dash: s.dash + 1 })), line, dead: () => line('mossy', 'biscuit', { dead: true }) };
    (window as unknown as { __hud: typeof api }).__hud = api;
    let t = 0;
    void prepareMatchJuice({ low: mode !== 'full' }).then(() => {
      line('Juniper', 'plumtree');
      line('mossy', 'dot');
      if (q.has('still')) return;
      const all = Object.keys(BEATS);
      let i = 0;
      t = window.setInterval(() => { kill(all[i++ % all.length]); if (i % 3 === 0) api.dash(); }, 2200);
    });
    return () => window.clearInterval(t);
  }, [mode, q]);

  const lead = q.has('lead');
  const tie = q.has('overtime') && !q.has('behindthem');
  const teams = q.has('teams');
  const state: MatchState = {
    place: lead || tie ? 1 : 2, kills, limit: q.has('teams') ? 40 : 25, streak: 4,
    rival: { name: 'mossy', kills: tie ? kills : lead ? 15 : 19, head: mossy?.src ?? null, font: face('mossy') },
    teams: q.has('teams') ? [{ score: tie ? 28 : 31, color: '#cf4a3a' }, { score: 28, color: '#3f78b8' }] : null,
  };
  return (
    <>
      <StageView place='street' you={null} stand={null} live={false} low plain />
      <img src={map === 'lounge' ? lounge : map === 'cause' ? cause : street} alt='' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      {(TAGS[map] ?? []).map(([name, x, y, color, ink]) => <Tag key={name} name={name} x={x} y={y} color={teams ? sideOf(name).color : color} ink={teams ? sideOf(name).color : ink} ours={teams && sideOf(name).ours} />)}
      <Hud state={q.has('alone') ? null : state} lines={lines} seconds={q.has('last') ? 7 : q.has('overtime') ? 0 : 161} overtime={q.has('overtime')} note={q.get('note') ?? (q.has('overtime') ? overtimeNote(kills, [tie ? kills : 19]) : null)}
        aim={{ crosshair: DEFAULT_SETTINGS.crosshair, rail: { id: n.rail, seconds: 1.2 }, dash: { id: n.dash, seconds: 2.5 }, boost: !q.has('far'), hit: n.hit }}
        badges={(q.get('badges') ?? 'top') as BadgePlace} mode={mode} onReady={(j) => { juice.current = j; }} />
    </>
  );
}
