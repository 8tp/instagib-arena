// The dice beside the name: two short words and a number, so it is free almost
// every time. Only letters, digits and _, 20 at most (server/auth.ts).
const A = ['quiet', 'brave', 'rusty', 'lucky', 'sleepy', 'swift', 'tiny', 'grumpy', 'merry', 'polite', 'odd', 'sunny', 'salty', 'spare', 'loud', 'left', 'extra', 'plain'];
const B = ['otter', 'kettle', 'pigeon', 'biscuit', 'badger', 'teapot', 'gecko', 'walrus', 'button', 'turnip', 'moth', 'lantern', 'cactus', 'spoon', 'magpie', 'pickle', 'wagon', 'boot'];

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
export const diceName = (): string => `${pick(A)}_${pick(B)}${10 + Math.floor(Math.random() * 90)}`;
