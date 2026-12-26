// What goes out to players: letters (with something in them or not), events, codes, coins and items.
import { Tabs, type TabDef } from '../kit';
import { AdminGrantTab } from '../economy/AdminGrant';
import { AdminItemsTab } from '../economy/AdminItems';
import { AdminCodesTab } from './AdminCodes';
import { AdminLettersTab } from './AdminLetters';
import { AdminEventsTab } from './AdminEvents';
import { useDesk } from './desk-core';

type Sub = 'letters' | 'events' | 'codes' | 'grant' | 'items';
const SUBS: TabDef<Sub>[] = [{ id: 'letters', label: 'Letters', sym: 'mail' }, { id: 'events', label: 'Events', sym: 'watch' }, { id: 'codes', label: 'Codes', sym: 'tag' }, { id: 'grant', label: 'Coins and items', sym: 'plus' }, { id: 'items', label: 'What they own', sym: 'crate' }];
export function Send({ sub, name }: { sub: string; name: string }) {
  const { go } = useDesk();
  const at = SUBS.find((s) => s.id === sub)?.id ?? 'letters';
  const who = name || undefined;
  return (
    <div className='d-send'>
      <Tabs label='Send' tabs={SUBS} value={at} onChange={(s) => go('send', s, name)} />
      {at === 'letters' && <AdminLettersTab key={name} initialPlayer={who} />}
      {at === 'events' && <AdminEventsTab />}
      {at === 'codes' && <AdminCodesTab />}
      {at === 'grant' && <AdminGrantTab key={name} initialPlayer={who} onInventory={(p) => go('send', 'items', p)} />}
      {at === 'items' && <AdminItemsTab key={name} initialPlayer={who} onGrant={(p) => go('send', 'grant', p)} />}
    </div>
  );
}
