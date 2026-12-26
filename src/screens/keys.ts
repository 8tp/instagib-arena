// A key's name as players say it. The rest comes from settings/keys.ts.
import { keyLabel } from '../settings/keys';

const NAMES: Record<string, string> = {
  '': 'None', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  ShiftLeft: 'Shift', ShiftRight: 'Right shift', ControlLeft: 'Ctrl', ControlRight: 'Right ctrl', AltLeft: 'Alt', AltRight: 'Right alt', Backspace: 'Backspace',
};
export const keyName = (code: string): string => NAMES[code] ?? keyLabel(code);
