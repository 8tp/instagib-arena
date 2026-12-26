// /changelog. Everything on it comes from src/game/whats-new.ts, like the page in
// the game and the update notes for Wavedash.

import { newsPage, type NewsEntry } from '../../src/game/whats-new';
import { hallOpen, longDate, type Page } from './page';

const list = (lines: readonly string[] = []): string => `<ul>${lines.map((l) => `\n<li>${l}</li>`).join('')}\n</ul>`;
const part = (name: string, lines?: readonly string[]): string => (lines?.length ? `\n<h2>${name}</h2>\n${list(lines)}` : '');
const older = (v: NewsEntry): string => `
<details id="v${v.id}"><summary>${v.title} <small>${v.id}, ${longDate(v.date)}</small></summary>
${list([...(v.added ?? []), ...(v.changed ?? []), ...(v.fixed ?? [])])}
</details>`;

const { now, since, before } = newsPage(hallOpen);

export const CHANGELOG: Page = {
  path: '/changelog',
  title: `What's New in Version ${now.id} | Instagib Arena`,
  description: `Version ${now.id} of Instagib Arena, ${now.title.toLowerCase()}: ${now.headline ?? ''}. What was added, fixed and changed, and every version before it.`,
  heading: "What's new",
  image: now.tiles?.[0]?.pic,
  body: `
<p class="lede">${now.title}. ${now.summary ?? ''}</p>
<p class="meta">Version ${now.id}, ${longDate(now.date)}</p>
<ul class="cards">${(now.tiles ?? []).map((t) => `
<li><img src="${t.pic.src}" width="${t.pic.width}" height="${t.pic.height}" alt="${t.pic.alt}" loading="lazy"><strong>${t.name}</strong><p>${t.line}</p></li>`).join('')}
</ul>${part('New', now.added)}${part('Changed', now.changed)}${part('Fixed', now.fixed)}${since.length ? `\n<h2 id="since">Since then</h2>${since.map(older).join('')}` : ''}
<h2 id="before">Before that</h2>${before.map(older).join('')}`,
};
