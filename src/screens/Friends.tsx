// Friends, everybody online, and the chat. Without a list of friends (`friends`
// null) the page is who is online and the chat.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Ask, Page, Seconds, Slab, Switch, Tabs, type TabDef } from '../kit';
import type { FriendAction, FriendSettings } from '../game/friends';
import { useFit } from './fit';
import { HeadPicture, Nothing } from './Ladder';
import type { RobotLook } from './look';
import { Sure } from './Sure';
import './friends.css';

export type FriendState = 'match' | 'menu' | 'away';
export type Friend = { id: string; name: string; label?: ReactNode; look?: RobotLook | null; state: FriendState; me?: boolean; match?: string }; // `match`: where you can join them
export type FriendsView = { friends: readonly Friend[]; asks: readonly Friend[]; sent: readonly Friend[]; blocked: readonly string[]; settings: FriendSettings };
export type ChatLine = { id: string | number; name: string; label?: ReactNode; color?: string; me?: boolean; guest?: boolean; text: string };
export type FriendsTab = 'friends' | 'online' | 'chat';

const STATE: Record<FriendState, string> = { match: 'In a match', menu: 'Online', away: 'Away' };
const CHAT_MAX = 240;

function Person({ f, sub, away, shown, onPoint, children }: { f: Friend; sub?: string; away?: boolean; shown?: boolean; onPoint?: (f: Friend) => void; children?: ReactNode }) {
  return (
    <li className={`${away ? 'is-away' : ''} ${shown ? 'is-shown' : ''}`} onPointerEnter={onPoint && (() => onPoint(f))} onFocus={onPoint && (() => onPoint(f))}>
      {f.look ? <HeadPicture look={f.look} /> : <span className='m-head' />}
      <span className='f-who'>
        <b className='m-name' data-fit=''>{f.label ?? f.name}</b>
        <span>{sub ?? f.match ?? STATE[f.state]}</span>
      </span>
      {children}
    </li>
  );
}

function FriendSettingsAsk({ view, onSettings, onAct, onClose }: { view: FriendsView; onSettings: (s: Partial<FriendSettings>) => void; onAct: (a: FriendAction, name: string) => void; onClose: () => void }) {
  return (
    <Ask title='Privacy' className='f-ask' onClose={onClose} actions={<Slab data-first onClick={onClose} sound='back'>Done</Slab>}>
      <Switch label='Requests' on={!view.settings.refuseRequests} onChange={(on) => onSettings({ refuseRequests: !on })} />
      <Switch label='Appear offline' on={view.settings.appearOffline} onChange={(on) => onSettings({ appearOffline: on })} />
      {view.blocked.length > 0 && (
        <section aria-label='Blocked'>
          <h3 className='k-x'>Blocked</h3>
          <ul className='f-blocked'>{view.blocked.map((n) => <li key={n}><span>{n}</span><Slab small aria-label={`Unblock ${n}`} onClick={() => onAct('unblock', n)}>Unblock</Slab></li>)}</ul>
        </section>
      )}
    </Ask>
  );
}

const Flag = ({ name, onReport }: { name: string; onReport: (name: string) => void }) => <Slab small sym='flag' className='f-report' title='Report' aria-label={`Report ${name}`} onClick={() => onReport(name)} />;

function Chat({ lines, canWrite, onSend, onReport, onSignIn }: { lines: readonly ChatLine[]; canWrite: boolean; onSend: (text: string) => void; onReport?: (name: string) => void; onSignIn?: () => void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLUListElement>(null);
  const low = useRef(true); // at the newest line, so stay there
  useEffect(() => {
    if (low.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return;
    low.current = true;
    onSend(t);
    setText('');
  };
  return (
    <section className='f-chat' aria-label='Chat'>
      <ul ref={box} className='p-scroll k-x' role='log' tabIndex={0} aria-label='Messages' onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {lines.map((l) => <li key={l.id}><b style={{ color: `color-mix(in srgb, ${l.me ? 'var(--k-you)' : l.color ?? '#fff'}, #fff 28%)` }}>{l.label ?? l.name}</b> {l.text}{onReport && !l.me && !l.guest && <Flag name={l.name} onReport={onReport} />}</li>)}
      </ul>
      {canWrite ? (
        <form className='k-field' onSubmit={send}>
          <input aria-label='Message' value={text} maxLength={CHAT_MAX} autoComplete='off' placeholder='Say something' onChange={(e) => setText(e.target.value)} />
          <Slab small tone='paper' disabled={!text.trim()} onClick={() => send()}>Send</Slab>
        </form>
      ) : onSignIn && <Slab sym='person' onClick={onSignIn}>Sign in</Slab>}
    </section>
  );
}

const POINT_MS = 90; // not everybody the pointer runs across

// Which friend stands at the right: the one you point at, the first until then.
function useShown(list: readonly Friend[]): [Friend | null, (f: Friend) => void] {
  const [id, setId] = useState<string | null>(null);
  const wait = useRef(0);
  useEffect(() => () => window.clearTimeout(wait.current), []);
  const point = (f: Friend) => {
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(() => setId(f.id), POINT_MS);
  };
  return [list.find((f) => f.id === id) ?? list[0] ?? null, point];
}

export function Friends({ friends, online, guests, chat, canWrite, card, onShow, onAdd, onAct, onSettings, onJoin, onDuel, waiting, onSend, onReport, onSignIn, onBack, onRetry, onInvite, inviting }: {
  friends: FriendsView | 'guest' | 'loading' | 'away' | null; // null: there is no list to have
  online: readonly Friend[] | 'loading' | 'away';
  guests: number;
  chat: readonly ChatLine[];
  canWrite: boolean;
  card?: ReactNode; // of the friend onShow named last
  onShow: (f: Friend | 'you' | null) => void; // who stands on .f-stand
  onAdd: (name: string) => Promise<string | null>; // or why that name can't be added
  onAct: (what: FriendAction, name: string) => void; onSettings: (s: Partial<FriendSettings>) => void;
  onDuel?: (f: Friend) => void; // ask, or take the question back
  waiting?: { name: string; endsAt: number } | null; // asked for a duel, no answer yet
  onJoin: (f: Friend) => void; onSend: (text: string) => void;
  onReport?: (name: string) => void;
  onSignIn?: () => void; onBack: () => void; onRetry: () => void;
  onInvite: () => void; inviting?: boolean; // a match only their link leads to
}) {
  const [tab, setTab] = useState<FriendsTab>(friends ? 'friends' : 'online');
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = typeof friends === 'string' ? null : friends;
  const mates = list ? [...list.friends].sort((a, b) => Number(a.state === 'away') - Number(b.state === 'away')) : [];
  const [shown, point] = useShown(tab === 'friends' && list ? [...list.asks, ...mates, ...list.sent] : []);
  const told = useRef(onShow);
  useEffect(() => { told.current = onShow; });
  const alone = tab === 'friends' && (friends === 'guest' || (!!list && !shown));
  const invite = alone && <Slab two tone='yellow' sym='link' className='f-invite' busy={inviting} onClick={onInvite}>Play with a friend</Slab>;
  useEffect(() => told.current(alone ? 'you' : shown), [shown, alone]);
  const known = new Set(list && [...list.friends, ...list.asks, ...list.sent].map((f) => f.name));
  const sent = new Set(list?.sent.map((f) => f.name));
  const people = typeof online === 'string' ? [] : online;
  const tabs: TabDef<FriendsTab>[] = [
    ...(friends ? [{ id: 'friends' as const, label: 'Friends', sym: 'people' as const, count: list?.friends.filter((f) => f.state !== 'away').length || undefined }] : []),
    { id: 'online', label: 'Online', sym: 'person', count: people.length + guests || undefined },
    { id: 'chat', label: 'Chat', sym: 'chat' },
  ];
  useFit(box, `${tab}${(tab === 'friends' ? list ? [...list.asks, ...list.friends, ...list.sent] : [] : people).map((f) => f.name).join('\n')}`);
  const add = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const why = await onAdd(name.trim());
    setBusy(false);
    setWrong(why);
    if (!why) setName('');
  };
  const join = (f: Friend) => f.match && <Slab small tone='paper' aria-label={`Join ${f.name}`} sound='go' onClick={() => onJoin(f)}>Join</Slab>;
  const duel = (f: Friend) => onDuel && f.state !== 'away' && (waiting?.name === f.name
    ? <Slab small sound='back' aria-label={`Waiting for ${f.name}. Cancel`} count={<Seconds until={waiting.endsAt} />} onClick={() => onDuel(f)}>Cancel</Slab>
    : <Slab small sym='duel' aria-label={`Ask ${f.name} for a duel`} disabled={!!waiting} onClick={() => onDuel(f)}>Duel</Slab>);
  const asking = (f: Friend) => (waiting?.name === f.name ? 'Waiting' : undefined);
  return (
    <Page title='Friends' onBack={onBack} className={`p-page f-page at-${tab}`}
      right={list && <Slab sym='lock' className='f-settings' onClick={() => setOpen(true)}>Privacy</Slab>}>
      <i className='f-stand' />
      <div className='f-left' ref={box}>
        <Tabs label='Who' tabs={tabs} value={tab} onChange={setTab} controls='who' />
        <div id='who' role='tabpanel' className='f-panel'>
          {tab === 'friends' && friends ? (
            friends === 'guest' ? <>{invite}<Slab sym='person' className='f-invite' onClick={onSignIn}>Sign in</Slab></>
            : typeof friends === 'string' ? <Nothing state={friends} onRetry={onRetry} /> : (
              <>
                <form className='f-add' onSubmit={(e) => void add(e)}>
                  <span className={`k-field ${wrong ? 'is-wrong' : ''}`}>
                    <input aria-label='Add a friend by name' aria-invalid={!!wrong} placeholder='Name' value={name} maxLength={20} autoComplete='off' autoCapitalize='none' spellCheck={false} onChange={(e) => { setName(e.target.value); setWrong(null); }} />
                    <Slab small tone='paper' sym='plus' disabled={!name.trim()} busy={busy} onClick={() => void add()}>Add</Slab>
                  </span>
                  {wrong && <span className='k-wrong k-x' role='alert'>{wrong}</span>}
                </form>
                {invite}
                <ul className='f-list p-scroll'>
                  {friends.asks.map((f) => (
                    <Person key={`ask ${f.id}`} f={f} sub='Request' shown={f === shown} onPoint={point}>
                      <Slab small tone='paper' aria-label={`Accept ${f.name}`} onClick={() => onAct('accept', f.name)}>Accept</Slab>
                      <Slab small sym='close' title='Decline' aria-label={`Decline ${f.name}`} sound='back' onClick={() => onAct('decline', f.name)} />
                      <Sure sym='block' title='Block' name={f.name} onYes={() => onAct('block', f.name)} />
                    </Person>
                  ))}
                  {mates.map((f) => (
                    <Person key={f.id} f={f} sub={asking(f)} away={f.state === 'away'} shown={f === shown} onPoint={point}>{join(f)}{duel(f)}<Sure sym='minus' title='Remove' name={f.name} onYes={() => onAct('remove', f.name)} /></Person>
                  ))}
                  {friends.sent.map((f) => (
                    <Person key={`sent ${f.id}`} f={f} sub='Sent' away shown={f === shown} onPoint={point}><Slab small sym='close' title='Take back' aria-label={`Take back the request to ${f.name}`} sound='back' onClick={() => onAct('cancel', f.name)} /></Person>
                  ))}
                </ul>
              </>
            )
          ) : typeof online === 'string' ? <Nothing state={online} onRetry={onRetry} /> : (
            <ul className='f-list p-scroll'>
              {online.map((f) => (
                <Person key={f.id} f={f} sub={sent.has(f.name) ? 'Request sent' : asking(f)}>
                  {onReport && !f.me && <Flag name={f.name} onReport={onReport} />}{join(f)}{mates.some((m) => m.name === f.name) && duel(f)}{list && !f.me && !known.has(f.name) && <Slab small sym='plus' aria-label={`Add ${f.name}`} title='Add friend' onClick={() => onAct('add', f.name)} />}
                </Person>
              ))}
              {guests > 0 && <li className='f-guests'>{guests} {guests === 1 ? 'guest' : 'guests'}</li>}
            </ul>
          )}
        </div>
      </div>
      {tab === 'friends' ? shown && (
        <section className='f-shown' aria-label={shown.name}>
          {card}
          {onReport && <Slab small sym='flag' className='f-tell' aria-label={`Report ${shown.name}`} onClick={() => onReport(shown.name)}>Report</Slab>}
        </section>
      ) : <Chat lines={chat} canWrite={canWrite} onSend={onSend} onReport={onReport} onSignIn={onSignIn} />}
      {open && list && <FriendSettingsAsk view={list} onSettings={onSettings} onAct={onAct} onClose={() => setOpen(false)} />}
    </Page>
  );
}
