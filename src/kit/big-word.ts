// The big face has English letters only. A word with any other letter is set in
// the text face as a whole, never letter by letter: className={`k-big ${bigWord(name)}`}.
const HAS = /^[\x20-\x7E\xA0°·×–—‘’“”•…]*$/;

export const bigWord = (word: string): string => (HAS.test(word) ? '' : 'k-plain');
