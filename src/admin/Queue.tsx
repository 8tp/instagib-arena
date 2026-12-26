// Everything that waits for a person: reports, odd names, mail that came back,
// feedback. The list at the left, the one at hand at the right. By keyboard: j and k
// or the arrows go through it, Enter opens what usually fits, x is "nothing wrong".
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Cap, Slab, Sym, type SymbolName } from '../kit';
import { postJSON } from './api';
import { Act, Chips } from './Act';
import { Before, Marks, MatchTable, Maybe, Reports, Said } from './Case';
import type { Desk, FeedbackRow, MailStop, NameDoubt, Person } from './desk';
import { useDesk, useKept, type Kept } from './desk-core';
import { dayName, Nothing, Who, Wrong } from './parts';
import type { ChatLine, ReportCase } from './people';
import { MAIL_WORD, REASON, REASON_SYM, toAct } from './people-words';
import { ago, old } from './when';

type Kind = 'report' | 'name' | 'mail' | 'feedback';
type Job = { key: string; sym: SymbolName; title: string; sub: string; n?: number } & (
  | { kind: 'report'; it: ReportCase } | { kind: 'name'; it: NameDoubt } | { kind: 'mail'; it: MailStop } | { kind: 'feedback'; it: FeedbackRow });
const GROUP: Record<Kind, string> = { report: 'Reports', name: 'Names', mail: 'Stopped mail', feedback: 'Feedback' };
const TYPE: Record<string, string> = { bug: 'Bug', feature: 'Idea', general: 'General' };

const reasonsOf = (c: ReportCase): string => [...new Set(c.reports.map((r) => REASON[r.reason]))].join(', ');
const jobs = (d: Desk): Job[] => [
  ...d.reports.map((it): Job => ({ kind: 'report', key: `r${it.key}`, it, sym: REASON_SYM[it.reports[0].reason], title: it.player.name, sub: `${reasonsOf(it)}, ${ago(it.last)}`, n: it.reports.length })),
  ...d.names.map((it): Job => ({ kind: 'name', key: `n${it.id}`, it, sym: 'name', title: it.name, sub: it.why === 'staff' ? 'Sounds like one of us' : 'May be a bad word' })),
  ...d.mail.map((it): Job => ({ kind: 'mail', key: `m${it.day}${it.kind}`, it, sym: 'news', title: MAIL_WORD(it.kind), sub: `${it.refused + it.failed} didn’t arrive, ${dayName(it.day)}` })),
  ...d.feedback.map((it): Job => ({ kind: 'feedback', key: `f${it.id}`, it, sym: 'chat', title: it.title, sub: `${TYPE[it.type] ?? it.type} by ${it.playerName}, ${ago(it.ts)}` })),
];

// What waits, what was put off, and what is closed: the last two only when asked for.
type View = 'open' | 'later' | 'closed';
const VIEWS: (readonly [View, string])[] = [['open', 'Waiting'], ['later', 'Later'], ['closed', 'Closed']];
type Letters = { feedback: FeedbackRow[] };
function useView(view: View): Kept<Desk> {
  const { queue, changed } = useDesk();
  const letters = useKept<Letters>(view === 'open' ? null : `/api/admin/metrics/feedback?limit=100&status=${view === 'later' ? 'ack' : 'resolved'}`, 0);
  const reports = useKept<{ cases: ReportCase[] }>(view === 'closed' ? '/api/admin/reports?state=closed' : null, 0);
  const again = useRef(async () => {});
  useEffect(() => { again.current = async () => { await Promise.all([letters.reload(), reports.reload()]); }; });
  useEffect(() => { if (changed) void again.current(); }, [changed]);
  const data = useMemo((): Desk | null => (letters.data && (view === 'later' || reports.data)
    ? { reports: (view === 'closed' && reports.data?.cases) || [], feedback: letters.data.feedback, names: [], mail: [], waiting: 0 } : null), [view, letters.data, reports.data]);
  return view === 'open' ? queue : { data, wrong: letters.wrong || reports.wrong, reload: () => again.current() };
}

export function Queue({ first }: { first: string }) {
  const [view, setView] = useState<View>('open');
  const { data, wrong, reload } = useView(view);
  const list = useMemo(() => (data ? jobs(data) : []), [data]);
  const [at, setAt] = useState('');
  const place = useRef(0); // where the last one was: the next moves up into it
  const i = list.findIndex((j) => j.key === at);
  const job = i >= 0 ? list[i] : list.find((j) => j.kind === first && !at) ?? list[Math.min(place.current, list.length - 1)];
  const here = job ? list.indexOf(job) : -1;
  useEffect(() => { if (here >= 0) place.current = here; }, [here]);
  const step = useCallback((by: 1 | -1) => {
    const next = list[Math.max(0, Math.min(list.length - 1, place.current + by))];
    if (next) setAt(next.key);
  }, [list]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [here]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, [role=dialog], [role=tablist], [role=radiogroup]'))) return;
      const by = e.key === 'j' || e.key === 'ArrowDown' ? 1 : e.key === 'k' || e.key === 'ArrowUp' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      step(by);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  return (
    <div className='d-queue'>
      <div className='d-list k-more' ref={box} aria-label={VIEWS.find(([v]) => v === view)?.[1]}>
        <Chips label='Show' value={view} of={VIEWS} onChange={(v) => { setView(v); setAt(''); place.current = 0; }} />
        {!data && wrong && <Wrong says={wrong} again={() => void reload()} />}
        {data && !job && <Nothing sym='check' title={NONE[view][0]}>{NONE[view][1]}</Nothing>}
        {list.map((j, n) => (
          <div key={j.key}>
            {list[n - 1]?.kind !== j.kind && <h2>{GROUP[j.kind]}<i>{list.filter((x) => x.kind === j.kind).length}</i></h2>}
            <button type='button' aria-current={j === job} onClick={() => setAt(j.key)}>
              <Sym name={j.sym} /><b>{j.title}</b>{(j.n ?? 0) > 1 && <i>{j.n}</i>}<span>{j.sub}</span>
            </button>
          </div>
        ))}
        {view === 'open' && list.length > 1 && <p className='d-keys'><Cap>J</Cap><Cap>K</Cap> up and down <Cap>Enter</Cap> what fits <Cap>X</Cap> nothing wrong</p>}
      </div>
      {job && (
        <div className='d-job' key={job.key}>
          {job.kind === 'report' && <Reported c={job.it} closed={view === 'closed'} />}
          {job.kind === 'name' && <Named n={job.it} />}
          {job.kind === 'mail' && <Stopped m={job.it} />}
          {job.kind === 'feedback' && <Letter f={job.it} />}
        </div>
      )}
    </div>
  );
}

const NONE: Record<View, [string, string]> = {
  open: ['Nothing waits', 'Reports from players, names that need a look, mail that came back and feedback show up here.'],
  later: ['Nothing put off', 'Feedback you want to come back to shows up here.'],
  closed: ['Nothing closed yet', 'Reports stay here for 180 days after they are closed.'],
};

// "Nothing wrong": the other way out of every job, on X.
function Fine({ children, onFine, sym = 'check' }: { children: ReactNode; onFine: () => Promise<void>; sym?: SymbolName }) {
  const [busy, setBusy] = useState(false);
  const go = useRef(async () => {});
  useEffect(() => { go.current = async () => { if (busy) return; setBusy(true); await onFine(); setBusy(false); }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'x' || e.repeat || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, [role=dialog]'))) return;
      e.preventDefault();
      void go.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <Slab small tone='yellow' sym={sym} busy={busy} className='d-fine' onClick={() => void go.current()}>{children}<Cap>X</Cap></Slab>;
}

function Reported({ c, closed }: { c: ReportCase; closed: boolean }) {
  const { did, open } = useDesk();
  const { data: p } = useKept<Person>(c.player.id ? `/api/admin/people/${encodeURIComponent(c.player.id)}` : null, 0);
  const ids = c.reports.map((r) => r.id);
  // Read only when it is opened, and the log says by whom: with somebody's page, or on its own for a guest.
  const unknown = c.player.id ? undefined : c.reports.find((r) => r.said);
  const { data: alone } = useKept<{ lines: ChatLine[] }>(unknown ? `/api/admin/reports/${unknown.id}/said` : null, 0);
  const said = p?.reports.filter((r) => ids.includes(r.id)).flatMap((r) => r.facts.chat ?? []) ?? alone?.lines ?? [];
  const career = p?.career ?? c.reports.find((r) => r.facts.career)?.facts.career;
  return (
    <>
      <header>
        <h2>{c.player.name}</h2>
        {p && <Marks p={p} />}
        <span className='d-dim'>{career ? `Level ${career.level}, ${old(career.since)}` : c.player.guest ? 'A guest without an account' : c.player.gone ? 'The account is gone' : ''}</span>
        {p && <Slab small sym='person' onClick={() => open(p.id)}>Everything</Slab>}
      </header>
      <div className='d-job-in k-more'>
        <Reports list={c.reports} />
        <MatchTable reports={c.reports} career={career} recent={p?.recent ?? null} />
        <Said lines={said} />
        {p && <Before name={p.name} list={p.actions} />}
        {p && <Maybe list={p.maybe} />}
      </div>
      <footer>
        {p && <Act who={p} reason={toAct(c.reports[0])} reports={closed ? [] : ids} keys={!closed} />}
        {!p && !c.player.id && <p className='d-dim'>They played without an account, so there is nothing to stop. If they come back, it is as somebody new.</p>}
        {closed ? <Slab small sym='undo' className='d-fine' onClick={() => void postJSON('/api/admin/reports/reopen', { reports: ids }).then((ok) => did(ok ? `Opened again: ${c.player.name}` : 'That didn’t work'))}>Open again</Slab> : <Fine onFine={async () => {
          const ok = await postJSON('/api/admin/reports/close', { reports: ids, outcome: 'nothing' });
          did(ok ? `Nothing wrong with ${c.player.name}` : 'That didn’t work', ok ? async () => !!(await postJSON('/api/admin/reports/reopen', { reports: ids })) : undefined);
        }}>Nothing wrong</Fine>}
      </footer>
    </>
  );
}

function Named({ n }: { n: NameDoubt }) {
  const { did, open } = useDesk();
  return (
    <>
      <header><h2>{n.name}</h2><span className='d-dim'>{old(n.since)}</span><Slab small sym='person' onClick={() => open(n.id)}>Everything</Slab></header>
      <div className='d-job-in k-more'>
        <p className='d-say'>{n.why === 'staff' ? 'It sounds like one of us. People may trust them with a password.' : 'The filter let it through, but there may be a bad word in it.'}</p>
        <p className='d-dim'>If it is fine, it won’t come up again unless they change it.</p>
      </div>
      <footer>
        <Act who={{ id: n.id, name: n.name }} reason='name' keys only={['name', 'warn', 'note']} />
        <Fine onFine={async () => { did((await postJSON('/api/admin/names/fine', { id: n.id })) ? `${n.name} is fine` : 'That didn’t work'); }}>It’s fine</Fine>
      </footer>
    </>
  );
}

function Stopped({ m }: { m: MailStop }) {
  const { did } = useDesk();
  const n = m.refused + m.failed;
  return (
    <>
      <header><h2>{MAIL_WORD(m.kind)}</h2><span className='d-dim'>{dayName(m.day, true)}</span></header>
      <div className='d-job-in k-more'>
        <p className='d-say'>{n} of {n + m.sent} letters didn’t arrive.</p>
        {m.refused > 0 && <p>{m.refused} came back: the address doesn’t exist, or the other side said no.</p>}
        {m.failed > 0 && <p>{m.failed} never left: our mail service didn’t take {m.failed === 1 ? 'it' : 'them'}. If this goes on, look at its status page and at the key on the server.</p>}
        <p className='d-dim'>We don’t keep whose they were. If more of them stop on that day, it comes up again.</p>
      </div>
      <footer><Fine onFine={async () => { did((await postJSON('/api/admin/mail/seen', { day: m.day, kind: m.kind, n })) ? 'Seen' : 'That didn’t work'); }}>Seen</Fine></footer>
    </>
  );
}

const DONE = { resolved: 'Done', ack: 'Later', spam: 'Spam' } as const;
function Letter({ f }: { f: FeedbackRow }) {
  const { did } = useDesk();
  const set = async (status: keyof typeof DONE | 'open') => !!(await postJSON(`/api/admin/feedback/${f.id}/status`, { status }));
  const move = async (status: keyof typeof DONE) => { const ok = await set(status); did(ok ? `“${f.title}”: ${DONE[status].toLowerCase()}` : 'That didn’t work', ok ? () => set(f.status as 'open') : undefined); };
  return (
    <>
      <header><h2>{f.title}</h2><span className='d-dim'>{TYPE[f.type] ?? f.type}, {ago(f.ts)}</span></header>
      <div className='d-job-in k-more'>
        <p className='d-say is-long'>{f.body}</p>
        <p>By <Who id={f.playerId} name={f.playerName} /></p>
        {f.userAgent && <p className='d-dim'>{f.userAgent}</p>}
      </div>
      <footer>
        <div className='d-kinds'>{f.status !== 'ack' && <Slab small sym='watch' onClick={() => void move('ack')}>Later</Slab>}<Slab small sym='block' onClick={() => void move('spam')}>Spam</Slab></div>
        {f.status === 'resolved' ? <Slab small sym='undo' className='d-fine' onClick={() => void set('open').then((ok) => did(ok ? 'It waits again' : 'That didn’t work'))}>Open again</Slab> : <Fine onFine={() => move('resolved')}>Done</Fine>}
      </footer>
    </>
  );
}
