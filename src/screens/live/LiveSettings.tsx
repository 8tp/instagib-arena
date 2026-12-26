// The Settings screen on the player's real settings, over a match or the menu.
import { useCallback, useState, type CSSProperties } from 'react';
import type { Settings as Saved } from '../../app-types';
import { previewAnnouncerPack } from '../../game/audio';
import { PageColors } from '../../kit';
import { autoGraphics, settleGraphics } from '../../settings/gfx-auto';
import { DEFAULT_SETTINGS } from '../../settings/codec';
import { PlayerName } from '../../ui/PlayerName';
import { slabColor } from '../look';
import '../match/theme.css';
import { Settings, type SettingsTab } from '../Settings';
import type { AllSettings } from '../settings-rows';
import { AccountMail } from './AccountMail';
import { Feedback } from './Feedback';
import { robotColor } from './hud-state';

const credits = () => { window.open('/sounds/CREDITS.txt', '_blank', 'noreferrer'); };

export default function LiveSettings({ settings, onChange, onBack, at, overMatch, guest, onSignIn, onLogOut, onAdmin, onDelete, onMail }: {
  settings: Saved;
  onChange: (s: Saved) => void;
  onBack: () => void;
  at?: SettingsTab;
  overMatch?: boolean;
  guest: boolean;
  onSignIn?: () => void;
  onLogOut?: () => void;
  onAdmin?: () => void;
  onDelete?: () => void;
  onMail?: () => void;
}) {
  const [feedback, setFeedback] = useState(false);
  const change = useCallback((s: AllSettings) => onChange(settleGraphics(settings, s)), [onChange, settings]);
  const auto = useCallback((s: AllSettings): AllSettings => autoGraphics(s), []);
  const name = settings.playerName || DEFAULT_SETTINGS.playerName || 'Guest';
  return (
    <PageColors.Provider value={overMatch ? 'is-match' : ''}>
    <div className={`k s-live ${overMatch ? 'is-match' : ''}`} style={overMatch ? undefined : { '--k-you': slabColor(robotColor({ name, looks: settings.looks })) } as CSSProperties}>
      <Settings
        settings={settings} onChange={change} autoGraphics={auto} at={at} onBack={onBack} overMatch={overMatch} hands email={guest || overMatch ? undefined : <AccountMail />}
        robotColor={robotColor({ name, looks: settings.looks })} hearVoice={previewAnnouncerPack} soundCredits={credits}
        name={<PlayerName name={name} font={settings.looks?.nameFont?.d} base='kit' />} guest={guest} onSignIn={onSignIn} onLogOut={onLogOut} onAdmin={onAdmin} onDelete={onDelete} onMail={onMail}
        onFeedback={() => setFeedback(true)}
      />
      {feedback && <Feedback name={guest ? undefined : name} onClose={() => setFeedback(false)} />}
    </div>
    </PageColors.Provider>
  );
}
