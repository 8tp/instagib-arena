// Your place as a metal badge: gold with a crown, silver shield, bronze round,
// a plain plum square from the 4th on. The shapes are files; the number is text
// in the big face, so it follows the font.
import { ordinal } from './match-data';
import '../player.css';

const SHAPES = ['place-1', 'place-2', 'place-3', 'place-n'];
const BASE = [169, 161, 165, 165]; // where the number stands, on a 240 grid
const SIZE = [130, 122, 117, 127];
// The middle of each file again: in a match it is the panels' color (player.css).
export const MIDDLE = [
  'M114.2,42.7Q120,38.2 125.8,42.7L135.4,50.3Q141.2,54.7 148.5,54.5L160.8,54.1Q168.1,53.9 170.1,60.9L173.5,72.7Q175.5,79.7 181.6,83.8L191.7,90.6Q197.8,94.7 195.3,101.6L191.1,113.1Q188.6,120 191.1,126.9L195.3,138.4Q197.8,145.3 191.7,149.4L181.6,156.2Q175.5,160.3 173.5,167.3L170.1,179.1Q168.1,186.1 160.8,185.9L148.5,185.5Q141.2,185.3 135.4,189.7L125.8,197.3Q120,201.8 114.2,197.3L104.6,189.7Q98.8,185.3 91.5,185.5L79.2,185.9Q71.9,186.1 69.9,179.1L66.5,167.3Q64.5,160.3 58.4,156.2L48.3,149.4Q42.2,145.3 44.7,138.4L48.9,126.9Q51.4,120 48.9,113.1L44.7,101.6Q42.2,94.7 48.3,90.6L58.4,83.8Q64.5,79.7 66.5,72.7L69.9,60.9Q71.9,53.9 79.2,54.1L91.5,54.5Q98.8,54.7 104.6,50.3Z',
  'M108.2,40.2Q120,36.8 131.8,40.2L176.2,52.9Q195.5,58.4 193.7,78.3L190,121.6Q187.8,147.7 167.5,164.3L131.9,193.4Q120,203.2 108.1,193.4L72.5,164.3Q52.2,147.7 50,121.6L46.3,78.3Q44.5,58.4 63.8,52.9Z',
  'M50.1,120a69.9,69.9 0 1 0 139.8,0a69.9,69.9 0 1 0-139.8,0Z',
  'M44.8,75.2Q44.8,51.2 68.8,51.2L171.2,51.2Q195.2,51.2 195.2,75.2L195.2,164.8Q195.2,188.8 171.2,188.8L68.8,188.8Q44.8,188.8 44.8,164.8Z',
];

export function PlaceBadge({ place, small, className = '' }: { place: number; small?: boolean; className?: string }) {
  const i = Math.min(4, Math.max(1, place)) - 1;
  const size = SIZE[i] * (small ? 1.3 : 1) * (place > 9 ? 0.72 : 1);
  return (
    <svg className={`m-place ${className}`} viewBox='0 0 240 240' role='img' aria-label={`${place}${ordinal(place)}`}>
      <image href={`/ui/badges/${SHAPES[i]}.svg`} x='-12' y='-12' width='264' height='264' />
      <path className='m-middle' d={MIDDLE[i]} />
      {i === 0 && <path className='m-middle is-crown' d='M86,48V12L103,30 120,2 137,30 154,12V48Z' />}
      {/* Below 80 px only the number. */}
      <text x='120' y={BASE[i] + (small ? 8 : 0) - (place > 9 ? 10 : 0)} fontSize={size}>
        {place}{!small && <tspan fontSize={size * 0.44}>{ordinal(place)}</tspan>}
      </text>
    </svg>
  );
}
