// Making a match. One that only a link leads to shows its link here; an open one starts by itself.
import { useEffect, useState, type ReactNode } from 'react';
import { copyInviteLink, inviteLink } from '../../lobby/helpers';
import { MatchLink } from '../Create';
import type { PageProps } from './Menu';
import { noLine } from './no-line';
import type { NewRoom } from './use-lobby';

const MADE_MS = 6000; // no answer by then: it can be pressed again

export function useOwnMatch({ lobby, join }: Pick<PageProps, 'lobby' | 'join'>): { make: (m: NewRoom) => void; busy: boolean; sheet: ReactNode } {
  const { away, link, refused, create, dropLink, retry } = lobby;
  const [asked, setAsked] = useState<number | null>(null); // `refused` when it was
  useEffect(() => {
    if (asked === null) return;
    const t = window.setTimeout(() => setAsked(null), MADE_MS);
    return () => window.clearTimeout(t);
  }, [asked]);
  return {
    make: (m) => {
      if (away) {
        noLine();
        return retry();
      }
      setAsked(refused);
      create(m);
    },
    busy: asked === refused && !link,
    sheet: link && (
      <MatchLink link={inviteLink(link.roomId)} onCopy={() => copyInviteLink(inviteLink(link.roomId))} onClose={() => { dropLink(); setAsked(null); }}
        onPlay={() => { dropLink(); join(link.roomId, link.mapId, true); }} />
    ),
  };
}
