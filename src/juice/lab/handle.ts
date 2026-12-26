// What a video or a test drives: the clock, the sounds that were asked for, and
// the current page's own play / skip.
import { advance, busy, now, setManual } from '../loop';
import { setGraphics } from '../level';
import { recordSounds, type Heard } from '../sound';

export type LabHandle = {
  ready: boolean;
  play?: (what?: string) => void;
  skip?: () => void;
  setManual: typeof setManual;
  advance: typeof advance;
  now: typeof now;
  busy: typeof busy;
  tape: Heard[];
  record: () => void;
  [key: string]: unknown;
};
export const lab: LabHandle = {
  ready: false, setManual, advance, now, busy, tape: [],
  record: () => {
    lab.tape.length = 0;
    recordSounds(lab.tape);
  },
};
(window as unknown as { __juice: LabHandle }).__juice = lab;

export const labQuery = new URLSearchParams(window.location.search);
export const labLow = labQuery.has('low');
setGraphics({ lowSpec: labLow, reducedEffects: labQuery.has('still') });
