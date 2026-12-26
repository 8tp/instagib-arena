// ?uilab=game: straight into a real match, for looking at the HUD and measuring
// it. &map=lounge &mode=tdm|duel|hill &bots=7 &hard &training (&first | &week) &room=CODE
// &watch=CODE; &plaza: the Plaza (&online: with a server); settings: &calm &low &lowest &speed &fps &captions &scale=1.2
// &badges=low|off &theme=white|plum|clear|robot|a theme's code &nobody (not known to the server)
import { useEffect, useMemo, useState } from 'react';
import type { Settings } from '../../app-types';
import { apiFetch } from '../../backend';
import { mapById } from '../../game/arena-map-data';
import type { GameMode } from '../../game/constants';
import { onEquipped } from '../../economy/equip-bus';
import { HUB_MAP } from '../../game/hub/protocol';
import { GameView, SpectatorView, type MatchConfig } from '../../InstagibClient';
import { Toasts } from '../../kit';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import { decodeTheme } from '../match/theme';

export default function GameLab() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  const [run, again] = useState(0);
  const own = useMemo(() => decodeTheme(q.get('theme') ?? ''), [q]);
  const [settings, set] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS, playerName: q.get('name') ?? 'biscuit', reducedEffects: q.has('calm'), lowSpec: q.has('low') || q.has('lowest'), showFps: q.has('fps'), captions: q.has('captions'), uiScale: Number(q.get('scale') ?? 1),
    ...(q.has('lowest') && { bloom: false, shadows: false, antialias: false, vignette: false }), volume: 0,
    showSpeed: q.has('speed'), hudTheme: own ? 'own' : q.get('theme') ?? undefined, hudThemes: own ? [{ ...own, id: 'own' }] : undefined, killBadge: (q.get('badges') ?? 'top') as 'top',
  }));
  useEffect(() => onEquipped((patch) => set((s) => ({ ...s, ...patch(s) }))), []);
  const url = `ws://${window.location.host}/ws/instagib`;
  const mapId = q.get('map') ?? (q.has('training') ? 'training' : q.has('plaza') ? HUB_MAP : 'lounge');
  const config: MatchConfig = q.has('plaza') && q.has('online') ? { mode: 'hub', mapId: HUB_MAP, serverUrl: url, with: q.get('with') ?? undefined } : q.has('room')
    ? { mode: 'multiplayer', mapId, serverUrl: url, roomId: q.get('room')!, pendingMap: true }
    : { mode: 'local', mapId, botCount: Number(q.get('bots') ?? (q.has('training') ? 0 : 7)), difficulty: q.has('hard') ? 'hard' : 'easy', training: q.has('training'), first: q.has('first'), weekly: q.has('week'), gameMode: (q.get('mode') ?? 'ffa') as GameMode, ...(q.has('plaza') && { hub: mapById(HUB_MAP).hub }) };
  const home = () => window.location.assign('?uilab');
  const toGuest = () => apiFetch('/api/auth/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  if (q.has('watch')) return <SpectatorView config={{ mode: 'spectator', mapId, serverUrl: url, roomId: q.get('watch')! }} settings={settings} onChangeSettings={set} onExit={home} />;
  return <><Toasts /><GameView key={run} config={config} settings={settings} onChangeSettings={set} onExit={home} onPlayAgain={() => again((n) => n + 1)} onLogin={home} onQuickMatch={home} onGuest={toGuest} loggedIn={false} who={q.has('nobody') ? '' : settings.playerName} /></>;
}
