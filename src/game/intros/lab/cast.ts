// Robots in full outfits for the lab.
import type { RobotLook } from '../../../screens/look';

const wear = (body: string, color: string, o: Partial<Record<'hat' | 'face' | 'back' | 'dye' | 'gun', string>>): RobotLook => ({
  body: `body.${body}`,
  color,
  items: { ...(o.hat && { hat: { d: `hat.${o.hat}` } }), ...(o.face && { face: { d: `face.${o.face}` } }), ...(o.back && { back: { d: `back.${o.back}` } }), ...(o.dye && { dye: { d: `dye.${o.dye}` } }), finish: { d: `gun.${o.gun ?? 'stock'}` } },
});
export const CAST: Record<string, { name: string; beam: string; look: RobotLook }> = {
  ozzy: { name: 'Ozzy', beam: '#ff2f45', look: wear('classic', '#efe4d2', { hat: 'tophat', face: 'monocle', back: 'cape.crimson', gun: 'reaper' }) },
  hero: { name: 'Marshmallow', beam: '#38f0ff', look: wear('chunk', '#47e6ba', { hat: 'cowboy', face: 'bandit', back: 'cape.royal', gun: 'tesla' }) },
  dot: { name: 'dot', beam: '#ffb02e', look: wear('dart', '#ffb52e', { hat: 'samurai', face: 'skull', back: 'katana', gun: 'dragon' }) },
  pip: { name: 'Pip', beam: '#ff6ad0', look: wear('crumb', '#ff5fb0', { hat: 'propeller', back: 'wings.angel', gun: 'popgun' }) },
  plain: { name: 'Player 4821', beam: '#7fe8ff', look: { color: '#2f86ff', body: 'body.classic', items: {} } },
};
