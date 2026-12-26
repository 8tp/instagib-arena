import { useState } from 'react';
import { Ask, Cap, Coins, Head, KeyField, Obj, Page, Pick, Pips, Row, Select, Slab, Slider, Status, Switch, Tabs, TextField } from '../../kit';
import { SymbolSheet } from './SymbolSheet';

const TABS = [{ id: 'hats', label: 'Hats' }, { id: 'guns', label: 'Guns' }, { id: 'backs', label: 'Backs' }] as const;

export default function KitLab() {
  const [tab, setTab] = useState<'hats' | 'guns' | 'backs'>('hats');
  const [on, setOn] = useState(true);
  const [v, setV] = useState(1.25);
  const [q, setQ] = useState('high');
  const [pack, setPack] = useState('b');
  const [key, setKey] = useState('Space');
  const [name, setName] = useState('mossy');
  const [ask, setAsk] = useState(false);
  return (
    <Page title='Kit' onBack={() => undefined} right={<Status level={12} at={0.64} coins={1240} />}>
      <div className='k-body' style={{ display: 'grid', gap: 26, gridTemplateColumns: '1fr 1fr', alignContent: 'start' }}>
        <div style={{ display: 'grid', gap: 26, justifyItems: 'start', alignContent: 'start' }}>
          {(['', 'is-hover', 'is-down', 'is-focus'] as const).map((c) => (
            <div key={c} style={{ display: 'flex', gap: 20 }}>
              <Slab tone='yellow' className={c}>Equip</Slab>
              <Slab tone='paper' className={c}>Free case</Slab>
              <Slab tone='you' className={c}>On</Slab>
              <Slab sym='target' className={c}>Training</Slab>
              <Slab two sym='people' sub='3 online' className={c}>Friends</Slab>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 20 }}>
            <Slab tone='yellow' disabled>Equip</Slab>
            <Slab disabled sym='lock'>Ranked</Slab>
            <Slab tone='yellow' busy>Equip</Slab>
            <Slab busy>Join</Slab>
          </div>
          <Tabs label='Kind' tabs={TABS} value={tab} onChange={setTab} />
          <div className='k-x' style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
            <Coins value={180} gain /> <Coins value={6000} short /> <Pips have={2} of={3} /> <Head color='#a4dd2b' /> <Head color='#cf5a3a' />
          </div>
          <Slab two sym='crate' tone='paper' style={{ width: 280 }} sub='1 ready' object={<Obj src='/ui/crate.webp' className='kl-crate' />}>Free case</Slab>
          <style>{'.kl-crate{right:14px;bottom:10px;width:110px;height:78px}'}</style>
        </div>
        <div className='k-x' style={{ display: 'grid', gap: 8, alignContent: 'start' }}>
          <Slider label='Mouse speed' value={v} min={0.1} max={6} step={0.01} onChange={setV} changed={v !== 1.25} onReset={() => setV(1.25)} note='31 cm per turn' />
          <Switch label='Shadows' on={on} onChange={setOn} changed={!on} onReset={() => setOn(true)} />
          <Switch label='Bloom' on={!on} onChange={setOn} off />
          <Row label='Quality'><Pick label='Quality' value={q} onChange={setQ} choices={[{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }]} /></Row>
          <Row label='Announcer'><Select label='Announcer' value={pack} onChange={setPack} choices={'abcdefgh'.split('').map((id) => ({ id, label: `Voice ${id.toUpperCase()}`, off: id === 'd' }))} /></Row>
          <Row label='Jump' changed={key !== 'Space'} onReset={() => setKey('Space')}><KeyField label='Jump' value={key} show={(c) => c.replace('Key', '')} onChange={setKey} /></Row>
          <Row label='Fire'><Cap>Left click</Cap></Row>
          <TextField label='Name' value={name} onChange={setName} wrong={name === 'taken' ? 'Taken' : null} maxLength={16} />
          <SymbolSheet />
          <div><Slab onClick={() => setAsk(true)}>Leave</Slab></div>
        </div>
      </div>
      {ask && <Ask title='Leave the match?' onClose={() => setAsk(false)} actions={<><Slab tone='yellow' data-first onClick={() => setAsk(false)}>Stay</Slab><Slab sym='leave'>Leave</Slab></>} />}
    </Page>
  );
}
