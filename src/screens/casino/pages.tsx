// The "i" page of each machine. Every number comes from the server's tables.
import { END_PAYS } from '../../game/casino/blackjack';
import { minePays, TILES } from '../../game/casino/mines';
import { GIVES, POKER_ONE_IN } from '../../game/casino/odds';
import { pocketChance } from '../../game/casino/drop';
import { mostPays, type GameId } from '../../game/casino/rules';
import { CASINO } from '../../game/economy-numbers';
import { LateProgram } from './late-show/LateProgram';
import { Page } from './Program';
import { HAND_ROWS } from './tables';
import { TrioPage } from './trio/TrioPage';

type Turn = { onClose: () => void; onCheck?: () => void };
const nf = (n: number) => n.toLocaleString('en-US');
const x = (v: number) => `x${nf(v / 100)}`;
const gives = (g: GameId) => `${GIVES[g].toFixed(1).replace(/\.0$/, '')}%`;

export function InfoPage({ game, bet, ...turn }: { game: GameId; bet: number } & Turn) {
  if (game === 'double') return <LateProgram bet={bet} {...turn} />;
  if (game === 'popcorn' || game === 'overcharge') return <TrioPage id={game} bet={bet} {...turn} />;
  if (game === 'blackjack') {
    return (
      <Page title='Blackjack' rows={[['Blackjack', x(END_PAYS.blackjack)], ['Closer to 21 than the cook', x(END_PAYS.won)], ['Same as the cook', x(END_PAYS.even)]]}
        text={['The cook draws to 16 and stands on every 17.', 'Double on your first two cards. Split two of a kind once.', 'Every card comes from a full deck.']}
        facts={[['Returns, played well', gives(game)]]} check='Check a past hand' {...turn} />
    );
  }
  if (game === 'poker') {
    return (
      <Page title='Jukebox Poker' wide rows={HAND_ROWS.map(([name, pays]) => [name, `x${pays}`])} text={['Hold the cards you like. The others are drawn once more, from the same deck.', 'Jacks or Better: a pair of Jacks, Queens, Kings or Aces.']}
        facts={[['Returns, played well', gives(game)], ['Full House', `1 in ${nf(POKER_ONE_IN['full-house'])}`], ['Royal Flush', `1 in ${nf(POKER_ONE_IN.royal)}`]]} check='Check a past hand' {...turn} />
    );
  }
  if (game === 'mines') {
    return (
      <Page title='The Minefield' rows={[1, 3, 10].map((m) => [`${m} ${m === 1 ? 'mine' : 'mines'}, 5 spots open`, x(minePays(m, 5))])}
        text={[`${TILES} spots. Where the mines lie is set before you dig.`, 'Take what it is worth any time. Hit a mine, and the bet is gone.', `A lawn pays ${nf(CASINO.mostWon)} at most.`]}
        facts={[['Returns, whenever you stop', gives(game)]]} check='Check a past lawn' {...turn} />
    );
  }
  if (game === 'drop') {
    return (
      <Page title='Drop' rows={(['low', 'middle', 'high'] as const).map((risk) => [`${{ low: 'Low', middle: 'Mid', high: 'High' }[risk]} risk, best of 8, 12, 16 rows`, ([8, 12, 16] as const).map((rows) => x(mostPays('drop', { risk, rows }))).join('\u2002')])}
        text={['At every bulb: left or right, the same chance.', 'More rows and more risk pay more at the edges, and less in the middle.']}
        facts={[['Returns', gives(game)], ['The edge, 8 rows', `1 in ${nf(1 / pocketChance(8, 0) / 2)}`], ['The edge, 16 rows', `1 in ${nf(1 / pocketChance(16, 0) / 2)}`]]} check='Check a past drop' {...turn} />
    );
  }
  return null;
}
