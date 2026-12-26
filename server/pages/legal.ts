// /privacy and /terms. Every sentence here is a promise: what it rests on in the
// code is listed in docs/privacy-facts.md. Change the code, change the page.

import { ADDRESS_DAYS } from '../addresses';
import { KEEP_ROUNDS_DAYS } from '../casino-book';
import { SESSION_MAX_AGE } from '../db';
import { NAME_HOLD_MS } from '../gone';
import { ERROR_DAYS } from '../browser-errors';
import { REPORT_DAYS } from '../moderation-tables';
import { KEEP_DAYS as PAIR_DAYS } from '../ranked-pairs';
import { HUB_NAME } from '../../src/game/hub/protocol';
import type { Page } from './page';

// Only the owner can fill these in. Empty: a marked gap on the page, and then neither
// CI nor the Docker build goes through (scripts/page-dates.ts --check).
export const OWNER = {
  who: '8tp', // who runs the game
  contact: 'support@instagib.win',
  backupDays: '14', // how long a copy of the database is kept, in days
};
export const openGaps = (): string[] => Object.entries(OWNER).filter(([, v]) => !v).map(([k]) => k);
const gap = (what: string): string => `<mark class="gap">[to fill in: ${what}]</mark>`;
const who = OWNER.who ? `<a href="https://github.com/${OWNER.who}">${OWNER.who}</a>` : gap('who runs the game');
const contact = OWNER.contact ? `<a href="mailto:${OWNER.contact}">${OWNER.contact}</a>` : gap('contact address');
const backups = OWNER.backupDays ? `${OWNER.backupDays} days` : gap('how many days');

const VISIT_DAYS = SESSION_MAX_AGE / 86_400_000;
const NAME_DAYS = NAME_HOLD_MS / 86_400_000;

const PRIVACY: Page = {
  path: '/privacy',
  title: 'Privacy | Instagib Arena',
  description: 'What Instagib Arena stores about you, for how long, who else gets it and how to delete it. You can play without an account, an email or your real name.',
  heading: 'Privacy',
  dated: true,
  body: `
<p class="lede">You can play without an account, an email address or your real name. This page says what we store all the same, for how long, and how to get rid of it.</p>
<table class="facts"><thead><tr><th>What</th><th>When</th><th>How long</th></tr></thead><tbody>
<tr><td>Your IP address, with what happened</td><td>You open the menu, play against bots, open your first case, send your first weekly run, sign in or send feedback</td><td>${ADDRESS_DAYS} days</td></tr>
<tr><td>One cookie</td><td>You open a case, finish a weekly run or sign in</td><td>${VISIT_DAYS} days</td></tr>
<tr><td>A guest: name, items, coins, stats, weekly runs</td><td>You open a case or finish a weekly run</td><td>${VISIT_DAYS} days after your last visit</td></tr>
<tr><td>An account: the same, our letters to you in the game, a scrambled password, an email if you gave one</td><td>You register</td><td>Until you delete it</td></tr>
<tr><td>The recording of a weekly run</td><td>You finish a run of the weekly challenge</td><td>Until the week after is over</td></tr>
<tr><td>Who you met in ranked, on which day, and who won</td><td>You play ranked</td><td>${PAIR_DAYS} days</td></tr>
<tr><td>Who you have traded with, and from the ${HUB_NAME}: your case battles, stalls and secrets you found, your best time on the course</td><td>You do any of that with an account</td><td>As long as the account</td></tr>
<tr><td>Rounds in the games hall of the ${HUB_NAME}: which game, the bet, how it ended</td><td>You play there</td><td>${KEEP_ROUNDS_DAYS} days</td></tr>
<tr><td>Chat</td><td></td><td>Not saved, unless somebody reports it</td></tr>
<tr><td>A report: who, about whom, why, and what our server saw</td><td>Somebody presses Report, or your view doesn't turn like your controller for three matches</td><td>${REPORT_DAYS} days after we have looked at it</td></tr>
<tr><td>An error message from the game, without who it was</td><td>Something breaks in your browser</td><td>${ERROR_DAYS} days</td></tr>
<tr><td>What we did about a player, like a warning</td><td>We act on a report</td><td>As long as the account or the guest</td></tr>
</tbody></table>
<h2>Just looking around</h2>
<p>There is no cookie. All we have is a few lines in the log and some numbers without a name, both further down. Your settings, crosshair, player name and training times stay in your own browser. Clear the browser's data for this site and they are gone. When you play online, your player name and your crosshair are sent along: the others see your name, and your crosshair when they watch you play.</p>
<h2>As a guest</h2>
<p>When you open your first case or finish your first run of the weekly challenge, we keep your name, items, coins, level, stats and weekly runs, and give your browser a cookie so we know you again. Stay away for ${VISIT_DAYS} days and all of it is deleted.</p>
<h2>With an account</h2>
<p>The same things, until you delete them. We keep your password only in a scrambled form that we can't read.</p>
<p>We can send you letters in the game, under Mail. We keep them with your account, with the time you opened one and collected what was in it.</p>
<p>When you play ranked, we note who you met on which day and who won, to notice arranged matches, and delete it after ${PAIR_DAYS} days.</p>
<p>If you play on Wavedash, they tell us your Wavedash ID and name, and you have no password with us. We send your totals, achievements and scores back to them for their own boards. <a href="https://wavedash.com/privacy">Wavedash's privacy page</a></p>
<h2>Your email</h2>
<p>You don't have to give us one. If you do, we use it to send you a link when you forget your password, and to tell you when the email on your account changes. No newsletter and no ads. The picture at the top is inside the mail and nothing is loaded when you open it, so we don't learn whether you did. Other players never see your email. You can change it or take it out in Settings, under Account.</p>
<p>The link works once, for one hour. We keep a scrambled copy of it for that long. We don't check that an email is yours, so look out for typing mistakes: a stranger would get the mail, with your player name in it.</p>
<h2>What other players see</h2>
<p>With an account: your name, level, items, stats, player card, your place on the leaderboards and whether you are online. Your friends can also see that you are in a match. They can join it if it is public, not ranked and has a free place. If you don't want that, choose to appear offline.</p>
<p>In a match everybody sees your player name, and a small controller beside it if you aim with one.</p>
<h2 id="drive-in">At the ${HUB_NAME}</h2>
<p>Everybody there sees your name and what you wear, the car you park with the things you sell from it, when you buy one of the things on show, and at the machines where you sit and what you win, not what you lose. If you battle for cases there, everybody sees what comes out. Boards there show the last large wins at the machines with name, game and amount, or who is playing where, both without you if you appear offline, and the best times of the day on the course.</p>
<p>With an account we keep who you have traded with, which stalls and secrets you have found and your best time on the course. Of a case battle we keep with whom it was, which case, what came out and who won. Of a round in the games hall we keep the game, the bet and the result, so that you can check it afterwards. The rounds are deleted after ${KEEP_ROUNDS_DAYS} days; what the achievements count, such as the coins you have bet in all, stays with the account. We also keep how much you have lost there today, because there is a limit for each day, and the numbers your rounds are drawn from.</p>
<h2>With a controller</h2>
<p>A controller gets a little help with aiming. So that nobody gets it by only saying they have one, your browser sends how far you push the right stick and how it is set when you play online. Our server compares that with how your view turns, and stores neither. If they don't fit, the help and the small controller are gone until the match is over. If they don't fit in three matches in a row and you are a guest or have an account, our server writes a note with your results. It is treated like a report: a person looks at it, and it is deleted ${REPORT_DAYS} days after that.</p>
<h2>The weekly challenge</h2>
<p>When you finish a run, your browser sends a recording of it: how you moved, turned and shot. Our server plays it again to work out the result, so nobody can make one up. We keep the recording of your best run until the week after is over. The result stays on that week's board. As a guest you are not on the board until you register. Our admins see every result and can take one off.</p>
<h2>Chat</h2>
<p>What you write in a match or at the ${HUB_NAME} goes to everybody in it. What you write in the menu goes to everybody in the menu. We don't save either, with one exception: if somebody reports you for what you wrote, your last ten lines are stored with the report. Apart from that, only the last 50 lines of the menu's chat stay in the server's memory, until it restarts. A filter stops the worst words. You can hide chat in Settings, under Comfort.</p>
<h2>Reports</h2>
<p>You can report a player for cheating, their name, chat, or leaving and stalling. We store who reported whom, when and why. Our server adds what it saw of the reported player: the match, their results and aim in it and overall, whether they left, and for chat their last ten lines. A scrambled form of both IP addresses is stored too, for ${ADDRESS_DAYS} days. We don't tell anybody who reported them.</p>
<p>Nothing happens by itself. A person looks at the report and decides, and it is deleted ${REPORT_DAYS} days after that. We can warn a player, mute them, give them a new name, take them off the leaderboards, reset their rating or suspend them. We tell them in the game, and keep a note of it with their account. If we got it wrong, write to ${contact}.</p>
<h2>IP addresses and the log</h2>
<p>The server writes down when somebody opens the menu, starts or finishes a match, opens their first case, sends their first weekly run, earns a medal in the weekly challenge, registers, signs in, sets a new password, changes their email or sends feedback, what happens to items, and what our admins do. Your email itself is never in the log. When we send a mail, the log says so, but not to whom. Many of these lines carry the IP address, and those about matches the player name. We use them to stop cheating and spam, to find faults and to see where new players give up. Our admins can also see which accounts have played from the same address, to notice when somebody who was suspended starts over. Nobody is blocked for that alone. If somebody hits almost every shot, the log gets a line so that a person can take a look. After ${ADDRESS_DAYS} days the addresses are removed. If you had no account and were never a guest, your player name goes with them.</p>
<p>When you put an item on the market, a scrambled form of your IP address is stored with the offer, so that nobody deals with themselves. It is removed when the offer ends, and after ${ADDRESS_DAYS} days at the latest.</p>
<p>Feedback is stored with your player name, your IP address and the browser you use. The address is removed after ${ADDRESS_DAYS} days, and the name and browser too if you had no account and were never a guest.</p>
<h2>What we only count</h2>
<p>Some things we just add up for each day, without noting who it was: which maps and modes are played and voted for, how searches in ranked go, how matches go with a mouse and with a controller, how many of a day's new players come back, whether a visit came from a search, a link or an invite, which browser and system it was, how long the game took to load, how smoothly it runs and with which graphics. What is left is a number, like “Firefox: 41”. The address of the page you came from is not kept.</p>
<p>If something in the game breaks, your browser sends us the error message and which of our files it happened in. Web addresses, numbers and whatever is in quotes are taken out before we store it, it doesn't say who it came from, and it is deleted after ${ERROR_DAYS} days. If you want to tell us what you were doing, use the Feedback button.</p>
<h2>Cookies</h2>
<p>One, called <em>igsession</em>. It says who you are when you come back, and lasts ${VISIT_DAYS} days. There are no advertising cookies and no ads.</p>
<h2>Who else gets something</h2>
<ul>
<li><strong>Railway</strong> runs the computer the game and its database are on. <a href="https://railway.com/legal/privacy">Their privacy page</a></li>
<li><strong>Cloudflare</strong> stands between you and that computer, so everything you send passes through it. It also counts visits for us: which page, which browser, which country, how fast it loaded. That works without cookies. If your browser can't reach us, it may tell Cloudflare. It also sends our mails, so it gets the address, the subject with your player name, and the text. It keeps a list of sent mails, with address and subject, for 31 days. Addresses that don't exist or that reported us as spam stay on its block list. <a href="https://www.cloudflare.com/privacypolicy/">Their privacy page</a></li>
<li><strong>Wavedash</strong>, only if you play there.</li>
</ul>
<p>Railway and Cloudflare are companies in the United States. Nobody else gets anything. Fonts, sounds and pictures come from our own server, and we don't sell what we know about you.</p>
<h2 id="delete">Delete it</h2>
<p><strong>Account:</strong> in the game, open Settings, then Account, then Delete account. Your name, password, email, items, coins, stats, friends, letters and weekly runs go at once, and it can't be undone. Nobody can take your name for ${NAME_DAYS} days, not even you.</p>
<p>What also belongs to somebody else stays, without you in it. In their list of sales and trades it says “Deleted player”, and lines of the log that are about both of you lose your name, ID and address. A report you made about somebody stays, without you. The lines and the reports about you alone are deleted.</p>
<p>Wavedash keeps what we sent them for their boards. If you start the game there again, you get a new, empty account.</p>
<p><strong>Guest:</strong> you don't have to do anything. Stay away for ${VISIT_DAYS} days.</p>
<p>We keep copies of the database in case it breaks. What you deleted can stay in those copies for up to ${backups}.</p>
<h2 id="school">If you go to school</h2>
<p>Many of our players do. So:</p>
<ul>
<li>We don't need to know who you are. Pick a made-up player name, not your real one.</li>
<li>You can leave the email empty. But without one we can't send you a link if you lose your password. A parent's address is fine too.</li>
<li>Never write your real name, school, address or phone number in chat. Strangers read it.</li>
<li>If you are under 13, ask a parent before you make an account.</li>
<li>Nothing in the game costs money, so nobody here can ask you for any. If somebody offers you money for your items, say no and tell us.</li>
<li>The games hall at the ${HUB_NAME} takes coins from the game, never money. If you or your parents don't want it, switch it off in Settings, under Comfort.</li>
<li>In a school, many people share one IP address. We can't tell from it who you are.</li>
</ul>
<p>Parents: write to ${contact} with the player name. We will tell you what we have and delete it if you want.</p>
<h2 id="contact">Write to us</h2>
<p>Instagib Arena is run by ${who}. You can ask what we have about you, and have it corrected or deleted: ${contact}. The Feedback button in the game works too, also without an account. Add a way to reach you if you want an answer. What you write to ${contact} lands in an ordinary mailbox, and we delete it when you ask.</p>`,
};

const TERMS: Page = {
  path: '/terms',
  title: 'Terms | Instagib Arena',
  description: 'The rules for playing Instagib Arena in plain words: fair play, items, trades and games without money, what we may do about cheaters, and the code.',
  heading: 'Terms',
  dated: true,
  body: `
<p class="lede">The game is free. In return, play fair and be decent. If you play, these rules apply.</p>
<h2>Fair play</h2>
<ul>
<li>No aimbots, wallhacks, changed game clients or scripts that aim, shoot or move for you on our server. The settings in the game are all fine, and so is binding keys.</li>
<li>No programs or adapters that turn a mouse into a controller to get its aim assist.</li>
<li>No arranged matches, and no second accounts to feed your first one.</li>
<li>Don't attack or overload the server. If you find a hole, <a href="https://github.com/8tp/instagib-arena/security">tell us in private</a> and don't use it.</li>
</ul>
<h2>Be decent</h2>
<p>No hate, threats, sexual talk or harassment, in chat or in names. Don't post private things about other people.</p>
<h2>What we may do</h2>
<p>If somebody breaks these rules, we can warn them, mute them, give them a new name, take them off the leaderboards, reset their rating, suspend them from online play, take back items and close the account. If you think we got it wrong, <a href="/privacy#contact">write to us</a>.</p>
<h2>Items, coins and cases</h2>
<ul>
<li>You get them by playing. They can't be bought with money, sold for money or paid out.</li>
<li>They only change looks and sounds. No item makes you stronger, faster or harder to see.</li>
<li>The chances of every case are shown in the game.</li>
<li>Trades, case battles and market deals between players use items and coins only, and they are final. We can undo one if it came from cheating or a mistake in the game.</li>
<li>In a case battle each of you pays for your own cases, and the winner gets everything. You both agree to that before it starts.</li>
<li>The games hall at the ${HUB_NAME} is for fun. Its games of chance take coins and pay coins, nothing else. The chances of every game are shown there and are the same for everybody. Results are final, unless something in the game was broken.</li>
<li>Don't buy, sell or trade items, coins or accounts for real money, here or anywhere else.</li>
<li>Items are part of the game, not your property. We may change how they look, what they cost and how rare they are.</li>
</ul>
<h2>Your account</h2>
<p>Keep your password to yourself. If you lose it and gave no email, we may not be able to give the account back. If you are under 13, ask a parent first. What we store is on the <a href="/privacy">privacy page</a>, and <a href="/privacy#delete">so is how to delete it</a>.</p>
<h2>No guarantees</h2>
<p>The game changes, has faults and is sometimes down. We may change or stop it at any time. You use it as it is, and as far as the law allows we are not liable for what goes wrong, lost items included.</p>
<h2>The code</h2>
<p>The <a href="https://github.com/8tp/instagib-arena">source code</a> is open under the GNU AGPL 3.0. You can run it, change it and pass it on. If you let others play a changed version over the internet, you have to offer them its source code under the same terms.</p>
<p>That covers the code only. The recorded sounds and the announcer's voices <a href="/sounds/CREDITS.txt">have terms of their own</a> and are not in the repository, and the fonts are under the Open Font License.</p>
<h2>On Wavedash</h2>
<p>If you play on Wavedash, <a href="https://wavedash.com/terms">their terms</a> count as well.</p>
<h2>Changes</h2>
<p>If the rules change, the date at the top changes. These rules are between you and ${who}.</p>`,
};

export const LEGAL_PAGES: Page[] = [PRIVACY, TERMS];
