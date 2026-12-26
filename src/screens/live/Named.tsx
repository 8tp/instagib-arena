// A name as other people see it: in its own font, with its badges.
import { NameBadges } from '../../ui/badges';
import { PlayerName } from '../../ui/PlayerName';

export function Named({ name, font, admin, verified }: { name: string; font?: string; admin?: boolean; verified?: boolean }) {
  return (
    <>
      <PlayerName name={name} font={font} base='kit' weight={800} />
      {(admin || verified) && <span style={{ marginLeft: '0.3em' }}><NameBadges admin={admin} verified={verified} /></span>}
    </>
  );
}
