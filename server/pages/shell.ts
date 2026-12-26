// The game's own page (index.html) under each address it answers to. The shell is
// written for the front page; every other address needs its own canonical, or
// Google folds it into the front page, and its own title and description.

import { ORIGIN } from './page';

export const SHELL_WORDS: Record<string, { title: string; description: string } | undefined> = {
  '/play': {
    title: 'Play Instagib Arena: Free Online Railgun FPS',
    description: 'Jump into a free-for-all, team match or 1v1 duel in your browser. One railgun, every hit kills. No download, and you can play as a guest.',
  },
};

const attr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function shellFor(route: string, shell: string): string {
  let html = shell
    .replaceAll(`href="${ORIGIN}/"`, `href="${ORIGIN}${route}"`)
    .replaceAll(`content="${ORIGIN}/"`, `content="${ORIGIN}${route}"`);
  const words = SHELL_WORDS[route];
  if (!words) return html;
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(words.title)}</title>`);
  for (const [name, value] of [
    ['description', words.description], ['og:title', words.title], ['og:description', words.description],
    ['twitter:title', words.title], ['twitter:description', words.description],
  ]) {
    html = html.replace(new RegExp(`(<meta\\s+(?:name|property)="${name}"\\s+content=")[^"]*`), (_, start: string) => start + attr(value));
  }
  return html;
}
