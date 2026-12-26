// The real Plaza over a connection of its own, for the labs: &live. The game gets one itself.
import { ONLINE_MAP_POOL } from '../../game/arena-data';
import { HUB_MAP, type HubPerson, type HubServerMessage } from '../../game/hub/protocol';
import type { HubTalk } from '../../game/hub/talk';
import type { ChatLine } from '../../game/types';

export const line = (id: number, name: string, text: string): ChatLine => ({ id, name, text, admin: false, verified: false, guest: false, at: Date.now() + 3_600_000 });

export function live(talk: HubTalk, onChat: (l: ChatLine) => void, onMe: (id: string) => void): () => void {
  const ws = new WebSocket(`${window.location.origin.replace(/^http/, 'ws')}/ws/instagib`);
  const send = (m: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  let clock = 0; // the server's is so much ahead
  let n = 0;
  ws.binaryType = 'arraybuffer';
  ws.onmessage = ({ data }) => {
    if (typeof data !== 'string') return;
    const m = JSON.parse(data) as { type: string; clientId: string; players: HubPerson[]; name: string; text: string; ts: number; serverTime: number };
    if (m.type === 'welcome') {
      onMe(m.clientId);
      send({ type: 'hello', maps: [...ONLINE_MAP_POOL, HUB_MAP], seats: true });
      send({ type: 'ping', ts: Date.now() });
      send({ type: 'hub-enter' });
    } else if (m.type === 'pong') clock = m.serverTime + (Date.now() - m.ts) / 2 - Date.now();
    else if (m.type === 'joined') talk.plug(send, () => Date.now() + clock);
    else if (m.type === 'meta') talk.meets(m.players);
    else if (m.type === 'peer-left') talk.gone(m.clientId);
    else if (m.type === 'chat') onChat(line((n += 1), m.name, m.text));
    else talk.hear(m as unknown as HubServerMessage);
  };
  ws.onclose = () => talk.unplug();
  return () => ws.close();
}
