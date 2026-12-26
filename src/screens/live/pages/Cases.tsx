import type { CaseId } from '../../../game/items/types';
import Door from '../../case/Door';
import { lookColor } from '../../look';
import type { PageProps } from '../Menu';

export default function CasesPage({ name, you, settings, what, onBack, go }: PageProps) {
  return <Door me={{ name, color: lookColor(you), looks: settings.looks ?? {} }} low={settings.lowSpec} start={what as CaseId | undefined} onBack={() => onBack()} onDone={() => go('locker')} />;
}
