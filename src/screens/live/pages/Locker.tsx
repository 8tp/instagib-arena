import { useCallback, useEffect } from 'react';
import type { RobotLook } from '../../look';
import type { LockerTab } from '../../locker-data';
import LockerPage from '../LockerPage';
import type { PageProps } from '../Menu';

const STAND = '.l-stand';

export default function Locker({ name, settings, onSettings, auth, stage, what, onSpot, onBack, go }: PageProps) {
  useEffect(() => onSpot({ stand: STAND, turns: true }), [onSpot]);
  const look = useCallback((you: RobotLook) => onSpot({ stand: STAND, turns: true, you }), [onSpot]);
  return (
    <LockerPage me={{ name, looks: settings.looks }} at={what as LockerTab | undefined} low={settings.lowSpec} still={settings.reducedEffects}
      settings={settings} onSettings={onSettings} doors={!!auth.account} stage={{ handle: stage, onLook: look }}
      onBack={onBack} go={go} onSignIn={() => go('signin')} />
  );
}
