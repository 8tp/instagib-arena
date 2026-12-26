// Puts the player's theme on the page while a match is on: every part of the HUD
// and the cards over it read the same variables.
import { useLayoutEffect, useMemo } from 'react';
import type { Settings } from '../../app-types';
import { hudVars, themeOf } from '../match/theme';
import { paintPlaces } from '../../juice/hud/sprites';
import '../match/theme.css';
import { robotColor } from './hud-state';

export function useHudTheme(s: Settings): void {
  const theme = themeOf(s);
  const robot = robotColor({ name: s.playerName, looks: s.looks });
  const { bg, text, mark, opacity } = theme;
  const vars = useMemo(() => hudVars({ bg, text, mark, opacity }, robot), [bg, text, mark, opacity, robot]);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
    paintPlaces(`rgb(${vars['--hud-rgb']})`, vars['--hud-text']);
    return () => { for (const k of Object.keys(vars)) root.removeProperty(k); };
  }, [vars]);
}
