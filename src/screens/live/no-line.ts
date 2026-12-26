import { useEffect, useRef } from 'react';
import { toast } from '../../deck-core';

export const noLine = () => toast('No connection', { tone: 'err' });

// Says it once when the line to the server is gone, and again only after it was back:
// it is tried again every few seconds, and each try ends in the same words.
export function useNoLine({ open, away }: { open: boolean; away: boolean }, on = true) {
  const said = useRef(false);
  useEffect(() => {
    if (open) said.current = false;
    else if (away && on && !said.current) {
      said.current = true;
      noLine();
    }
  }, [open, away, on]);
}
