// /faq: what people ask first, in a sentence or two, with the way to the longer answer.

import { TRADE } from '../../src/game/items/types';
import { hallOpen, type Page } from './page';

const ASKED: ReadonlyArray<readonly [string, string]> = [
  ['Does it cost anything?', 'No. There is nothing to buy and there are no ads.'],
  ['Do I need an account?', 'No. Open the page, choose a name and play. With a free account you keep your things for good, play ranked and trade.'],
  ['Can I play on a phone?', 'Only with a controller, or a mouse and a keyboard. There are no touch controls.'],
  ['Can I play with a controller?', 'Yes, with one for Xbox, PlayStation or Switch, in every menu and match. It gets a light aim assist, but never in ranked or with gyro.'],
  ['It stutters. What can I do?', 'Open Settings, then Video, and choose lower graphics.'],
  ['Do items make me better?', 'No. They change looks and sounds, never how you move or shoot.'],
  ['How do I get coins?', 'By playing: matches, goals, levels and the <a href="/training#weekly">weekly challenge</a>, or by selling things you don\'t need. You can\'t buy them.'],
  ['What is Rush hour?', 'Every day from 20:00 to 21:00 UTC, online matches pay double coins. Every second weekend they pay double XP. You don\'t have to do anything for it, and the menu tells you when it starts where you live.'],
  ['What is the Top Shelf?', 'A shelf in the Market with things you have to earn before you can buy them, like a gun for a perfect match. They are yours for good: you can\'t trade or sell them.'],
  ['When can I trade?', `With an account, from level ${TRADE.minLevel}, after ${TRADE.minMatches} finished matches and one day. <a href="/drive-in#trade">How a trade works</a>`],
  ['Can I get a trade back?', 'No, trades are final. So read the last page before you confirm. If somebody cheated or the game made a mistake, write to us.'],
  ...(hallOpen ? [
    ['Is the games hall gambling?', 'Its games are games of chance, but there is no money in them. You play with coins from the game, and coins can\'t be bought, sold or paid out. You can switch the hall off in Settings, under Comfort. <a href="/drive-in#games">More about it</a>'],
  ] as const : []),
  ['Somebody cheats or insults me. What now?', 'Open their player card and press the small flag. A person looks at every report.'],
  ['I forgot my password.', 'If your account has an email, press “Forgot password?” where you sign in and we send you a link. Without an email we may not be able to help.'],
  ['How do I delete my account?', 'In Settings, under Account. <a href="/privacy#delete">What happens then</a>'],
];

export const FAQ: Page = {
  path: '/faq',
  title: 'Questions and Answers | Instagib Arena',
  description: 'Short answers about Instagib Arena: what it costs, accounts, phones and controllers, coins, trading, Rush hour, reports and lost passwords.',
  heading: 'Questions and answers',
  body: ASKED.map(([q, a]) => `
<h2>${q}</h2>
<p>${a}</p>`).join(''),
};
