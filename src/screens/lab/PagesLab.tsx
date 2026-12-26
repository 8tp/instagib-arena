import { useEffect, useState } from 'react';
import { mapStill } from '../../ui/map-stills';
import { PlayerCard } from '../../ui/player-card';
import { Friends, type ChatLine, type Friend, type FriendsView } from '../Friends';
import { Loading } from '../Loading';
import { slabColor } from '../look';
import { Progress, wearNext, type ProgressTab } from '../Progress';
import { SignIn, GuestNote, Privacy, type SignInError } from '../SignIn';
import { StageView } from '../StageView';
import { Welcome, type WelcomeStep } from '../Welcome';
import { Slab } from '../../kit';
import { FEATS, ROAD, STATS, TODAY, WEEK } from './progress-sample';
import { LabCard } from './LabCard';
import { nameFace, useNameFaces } from './name-face';
import { CARD, LOOKS, robot, YOU } from './sample';

const friend = (name: keyof typeof LOOKS, state: Friend['state'], more: Partial<Friend> = {}): Friend => ({ id: name, name, look: LOOKS[name], state, ...more });
const FRIENDS: Friend[] = [
  friend('dot', 'away'), friend('Kettle', 'match', { match: 'Lounge, 3 of 8', label: <span style={{ ...nameFace('wide'), color: '#ffc71f' }}>Kettle</span> }),
  friend('sir_reginald', 'match'), friend('Juniper', 'menu', { label: <span style={nameFace('script')}>Juniper</span> }), friend('plumtree', 'away'),
];
const VIEW: FriendsView = { friends: FRIENDS, asks: [friend('pancake', 'away')], sent: [friend('mossy', 'away')], blocked: ['Rude Name'], settings: { refuseRequests: false, appearOffline: false } };
const ONLINE: Friend[] = [friend('mossy', 'match'), friend('Kettle', 'match'), friend('Ozzy B', 'menu'), { id: 'long', name: 'TheLongestNameEver20', state: 'match', look: robot('#5a86b0') }, friend('Juniper', 'menu')];
const SAID: [string, string, string?][] = [['mossy', 'anyone for a team match?', '#cf9a7a'], ['Kettle', 'me', '#ffc71f'], ['Ozzy B', 'one more here, give me a minute, I have to find out why my hat is on backwards', '#c79bff'], ['biscuit', 'that is how wizards wear it'], ['mossy', 'made one, it is on Derrick', '#cf9a7a'], ['Kettle', 'joining', '#ffc71f']];
const COLORS = [['#a4dd2b', 'Lime'], ['#ffc71f', 'Yellow'], ['#ff8a3c', 'Orange'], ['#ff5a5f', 'Red'], ['#ff7ac3', 'Pink'], ['#b48cff', 'Purple'], ['#5aa9ff', 'Blue'], ['#37d6d0', 'Cyan'], ['#f2ead8', 'White']].map(([hex, name]) => ({ hex, name }));
const ODD = ['quiet_otter', 'TinCan', 'left_boot', 'Marmalade', 'eleven'];

// ?uilab=signin [&register &guest &error=invalid] | friends [&nolist &empty &guest &state=away]
// | loading [&at=0.6] | welcome [&step=look|case|go] | progress [&tab=goals|feats|stats &state=away]
export default function PagesLab() {
  const q = new URLSearchParams(window.location.search);
  const page = q.get('uilab');
  const state = q.get('state');
  useNameFaces();
  const [look, setLook] = useState(page === 'welcome' ? robot('#a4dd2b') : YOU);
  const [tab, setTab] = useState<ProgressTab>((q.get('tab') as ProgressTab | null) ?? 'level');
  const [chat, setChat] = useState<ChatLine[]>(() => SAID.map(([name, text, color], id) => ({ id, name, text, color, me: name === 'biscuit' })));
  useEffect(() => { document.querySelector<HTMLElement>('.k')?.style.setProperty('--k-you', slabColor(look.color)); }, [look]);
  const [shown, setShown] = useState<Friend | 'you' | null>(null);
  const home = () => window.location.assign('?uilab=home');
  if (page === 'loading') return <Loading map={{ name: 'Cul-de-sac', picture: mapStill('nuketown') }} mode='ffa' goal={25} at={Number(q.get('at') ?? 0.6)} tip='Boost off a wall to change direction in the air.' />;
  const all: WelcomeStep[] = ['name', 'look', 'case', 'go'];
  const from = q.get('step') as WelcomeStep | null;
  const stand = page === 'welcome' ? '.w-stand' : page === 'friends' && shown ? '.f-stand' : page === 'progress' && tab !== 'stats' ? '.p-stand' : null; // on Stats it stands on your card
  return (
    <>
      <StageView place={page === 'signin' ? 'street' : 'room'} you={!stand ? null : page === 'friends' ? (shown === 'you' ? look : shown?.look ?? null) : page === 'progress' && tab === 'level' ? wearNext({ ...look, items: { ...look.items, back: undefined } }, ROAD, 12) : look} stand={stand} live={!q.has('still')} low={q.has('still')} flat={q.has('flat')} />
      {page === 'signin' && <SignIn register={q.has('register')} name={q.get('name') ?? ''} onSubmit={() => new Promise((r) => { window.setTimeout(() => r((q.get('error') as SignInError | null)), 300); })} onGuest={q.has('guest') ? home : undefined} onClose={home} />}
      {page === 'friends' && (
        <Friends friends={q.has('nolist') ? null : q.has('guest') ? 'guest' : q.has('empty') ? { ...VIEW, friends: [], asks: [], sent: [], blocked: [] } : VIEW} online={state === 'away' || state === 'loading' ? state : ONLINE} guests={12} chat={chat} canWrite={!q.has('guest')} card={shown && shown !== 'you' && <PlayerCard card={{ ...CARD, name: shown.name }} />} onShow={setShown}
          onAdd={() => Promise.resolve('No player of that name')} onAct={() => undefined} onSettings={() => undefined} onJoin={() => undefined} onSignIn={q.has('guest') ? home : undefined} onBack={home} onRetry={() => undefined}
          onInvite={() => undefined} onSend={(text) => setChat((c) => [...c, { id: c.length, name: 'biscuit', me: true, text }])} />
      )}
      {page === 'welcome' && (
        <Welcome steps={from ? all.slice(all.indexOf(from)) : all} name={from ? 'biscuit' : ''} look={look} bodies={[{ id: 'body.classic', name: 'Classic' }, { id: 'body.dart', name: 'Dart' }, { id: 'body.chunk', name: 'Chunk' }]} colors={COLORS}
          onName={(n) => Promise.resolve(n.length < 3 ? 'At least 3 letters' : null)} onDice={() => ODD[Math.floor(Math.random() * ODD.length)]} onLook={(c) => setLook((l) => ({ ...l, ...c }))}
          nameNote={<GuestNote />} note={<Privacy />} caseStep={(next) => <div style={{ position: 'absolute', left: 44, bottom: 44, display: 'grid', gap: 20, width: 460 }}><Privacy /><Slab tone='yellow' onClick={next}>The case screen goes here</Slab></div>}
          onGo={home} onSignIn={() => window.location.assign('?uilab=signin')} onSkip={home} />
      )}
      {page === 'progress' && (
        <Progress tab={tab} onTab={setTab} level={12} at={0.64} xp={1280} of={2000} road={ROAD} daily={TODAY} weekly={WEEK} feats={FEATS} hidden={6} stats={STATS} card={<LabCard />}
          state={state === 'away' || state === 'loading' ? state : 'ready'} onCollectGoal={() => undefined} onCollectLevel={() => undefined} onBack={home} onRetry={() => undefined} />
      )}
    </>
  );
}
