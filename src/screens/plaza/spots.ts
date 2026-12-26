// Boxes that belong to somebody on the screen. The 3D loop moves them (style.left and top, in
// px); if it doesn't, they stand where meet.css puts them.
export const plazaSpots: Record<'near' | 'you' | 'they' | 'youCase' | 'theyCase' | 'seat', HTMLElement | null> = { near: null, you: null, they: null, youCase: null, theyCase: null, seat: null };
