// What draws items is a piece of the game: only once some are shown.
let drawing: Promise<void> | null = null;
export const drawItems = (): Promise<void> => (drawing ??= import('./item-pictures').then((m) => m.lend(), () => { drawing = null; }));
