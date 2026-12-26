// The line for right now, along the top edge of the menu, the results and the pause
// menu. Never over the arena.
import { useSyncExternalStore } from 'react';
import { nowText, onNowText } from '../game/now-line';
import './now-line.css';

export function NowLine() {
  const text = useSyncExternalStore(onNowText, nowText);
  return <div className='n-now' role='status'>{text && <p key={text}>{text}</p>}</div>;
}
