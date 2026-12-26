// Create match: online, with bots, or one that is already open. What you chose
// is on the yellow slab, as the next match is on Play.
import { useState, type ReactNode } from 'react';
import { Ask, Page, Pick, Row, Slab, Slider, Switch, Sym, Tabs, type TabDef } from '../kit';
import { Nothing } from './Ladder';
import { MODES, type ModeId } from './match/modes';
import './side.css';
import './create.css';

export type CreateTab = 'online' | 'bots' | 'open';
export type MapChoice = { id: string; name: string; picture: string | null };
export const ANY_MAP = 'any';
export type OnlineChoice = { mode: ModeId; map: string; players: number; open: boolean; bots: boolean };
export type Skill = 'easy' | 'medium' | 'hard';
export type BotsChoice = { mode: ModeId; map: string; bots: number; skill: Skill };
export type OpenMatch = { id: string; map: MapChoice; mode: ModeId; players: number; of: number; watching: number; voting?: boolean; full?: boolean };

const TABS: readonly TabDef<CreateTab>[] = [
  { id: 'online', label: 'Online', sym: 'people' },
  { id: 'bots', label: 'With bots', sym: 'robot' },
  { id: 'open', label: 'Open matches', sym: 'flag' },
];
const SKILLS = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }] as const;
const WHO = [{ id: 'all', label: 'Everyone' }, { id: 'link', label: 'Link only' }] as const;

function Maps({ maps, value, onChange }: { maps: readonly MapChoice[]; value: string; onChange: (id: string) => void }) {
  const tile = (id: string, name: string, art: ReactNode) => (
    <Slab key={id} role='radio' aria-checked={value === id} tone={value === id ? 'paper' : 'plum'} className='c-map' sound={value === id ? 'none' : 'press'} aria-label={name} onClick={() => value !== id && onChange(id)}>
      {art}<span>{name}</span>
    </Slab>
  );
  return (
    <div className='c-maps' role='radiogroup' aria-label='Map'>
      {maps.map((m) => tile(m.id, m.name, m.picture ? <img src={m.picture} alt='' draggable={false} /> : <i />))}
      {maps.length > 1 && tile(ANY_MAP, 'Any map', <i><Sym name='dice' /></i>)}
    </div>
  );
}

function Matches({ matches, onCreate, onJoin, onWatch, onRetry }: { matches: readonly OpenMatch[] | 'loading' | 'away'; onCreate: () => void; onJoin: (id: string) => void; onWatch: (id: string) => void; onRetry: () => void }) {
  if (typeof matches === 'string') return <Nothing state={matches} onRetry={onRetry} />;
  if (!matches.length) return <Nothing state='none' word='No open matches'><Slab two tone='yellow' sym='flag' onClick={onCreate}>Create one</Slab></Nothing>;
  return (
    <ul className='c-open p-scroll'>
      {matches.map((m) => (
        <li key={m.id}>
          {m.map.picture ? <img src={m.map.picture} alt='' draggable={false} /> : <i />}
          <span className='c-what'><b>{m.map.name}</b><span><Sym name={MODES[m.mode][0]} />{MODES[m.mode][1]}</span></span>
          {m.voting && <span className='r-more'>Voting</span>}
          {m.watching > 0 && <span className='c-eye r-more' aria-label={`${m.watching} watching`}><Sym name='eye' />{m.watching}</span>}
          <span>{m.players} of {m.of}</span>
          <Slab small aria-label={`Watch ${m.map.name}`} onClick={() => onWatch(m.id)}>Watch</Slab>
          <Slab small tone='paper' mid disabled={m.full} aria-label={`Join ${m.map.name}`} sound='go' onClick={() => onJoin(m.id)}>{m.full ? 'Full' : 'Join'}</Slab>
        </li>
      ))}
    </ul>
  );
}

export function Create({ tab, onTab, modes, mapsFor, most, online, onOnline, bots, onBots, matches, busy, onCreate, onPlayBots, onJoin, onWatch, onBack, onRetry }: {
  tab: CreateTab; onTab: (t: CreateTab) => void;
  modes: readonly ModeId[];
  mapsFor: (mode: ModeId) => readonly MapChoice[];
  most: number; // players in a match
  online: OnlineChoice; onOnline: (c: OnlineChoice) => void;
  bots: BotsChoice; onBots: (c: BotsChoice) => void;
  matches: readonly OpenMatch[] | 'loading' | 'away';
  busy?: boolean;
  onCreate: () => void; onPlayBots: () => void;
  onJoin: (id: string) => void; onWatch: (id: string) => void;
  onBack: () => void; onRetry: () => void;
}) {
  const withBots = tab === 'bots';
  const now = withBots ? bots : online;
  const duel = now.mode === 'duel';
  const maps = mapsFor(now.mode);
  const chosen = maps.find((m) => m.id === now.map);
  const set = (change: { mode: ModeId } | { map: string }) => {
    const next = { ...now, ...change };
    // A map this mode isn't played on: any of them.
    if (!mapsFor(next.mode).some((m) => m.id === next.map)) next.map = ANY_MAP;
    if (withBots) onBots(next as BotsChoice);
    else onOnline(next as OnlineChoice);
  };
  return (
    <Page title='Create match' onBack={onBack} className='p-page p-create'>
      <div className='p-tabs'><Tabs side label='How' tabs={TABS} value={tab} onChange={onTab} controls='create' /></div>
      <i className='p-stand' />
      {tab !== 'open' && (
        <Slab tone='yellow' className='p-go has-map' sound='go' busy={busy} onClick={withBots ? onPlayBots : onCreate}>
          <span className='p-word'>{withBots ? 'Play' : 'Create'}</span>
          {chosen?.picture ? <img src={chosen.picture} alt='' draggable={false} /> : <i className='c-any'>{!chosen && <Sym name='dice' />}</i>}
          <span className='p-foot'><b>{chosen?.name ?? 'Any map'}</b>{MODES[now.mode][1]}</span>
        </Slab>
      )}
      <div className='p-main p-scroll' id='create' role='tabpanel'>
        {tab === 'open' ? <Matches matches={matches} onCreate={() => onTab('online')} onJoin={onJoin} onWatch={onWatch} onRetry={onRetry} /> : (
          <>
            <Pick label='Mode' value={now.mode} choices={modes.map((m) => ({ id: m, label: MODES[m][1], sym: MODES[m][0] }))} onChange={(mode) => set({ mode })} />
            <Maps maps={maps} value={chosen ? now.map : ANY_MAP} onChange={(map) => set({ map })} />
            <div className='c-rows k-x'>
              {withBots ? (
                <>
                  <Row label='Difficulty'><Pick label='Difficulty' value={bots.skill} choices={SKILLS} onChange={(skill) => onBots({ ...bots, skill })} /></Row>
                  {!duel && <Slider label='Bots' value={bots.bots} min={1} max={most - 1} step={1} onChange={(n) => onBots({ ...bots, bots: Math.round(n) })} />}
                </>
              ) : (
                <>
                  <Row label='Who can join'><Pick label='Who can join' value={online.open ? 'all' : 'link'} choices={WHO} onChange={(w) => onOnline({ ...online, open: w === 'all' })} /></Row>
                  {!duel && <Slider label='Players' value={online.players} min={2} max={most} step={1} onChange={(n) => onOnline({ ...online, players: Math.round(n) })} />}
                  {!duel && <Switch label='Fill with bots' on={online.bots} onChange={(on) => onOnline({ ...online, bots: on })} />}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Page>
  );
}

// A match only friends can join: its link, and on into it.
export function MatchLink({ link, onCopy, onPlay, onClose }: { link: string; onCopy: () => void | Promise<unknown>; onPlay: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Ask title='Invite friends' onClose={onClose} actions={<Slab tone='yellow' mid className='c-play' sound='go' onClick={onPlay}>Play</Slab>}>
      <div className='k-field c-link'>
        <input readOnly aria-label='Link' value={link} onFocus={(e) => e.target.select()} />
        <Slab small tone='paper' sym={copied ? 'check' : 'copy'} data-first='' onClick={() => { void Promise.resolve(onCopy()).then(() => setCopied(true), () => undefined); }}><span aria-live='polite'>{copied ? 'Copied' : 'Copy link'}</span></Slab>
      </div>
    </Ask>
  );
}
