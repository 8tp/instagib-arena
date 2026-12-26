// Before there is anything to press: Home's street and its logo, where they will
// be, so the menu only has to appear on top.
import '../kit/type.css';
import '../kit/tokens.css';
import './splash.css';

export function Splash() {
  return (
    <div className='k q-splash' role='status' aria-label='Loading' aria-busy='true'>
      <picture>
        <source media='(max-aspect-ratio: 4/5)' srcSet='/ui/street-tall.webp' />
        <img className='q-street' src='/ui/street.webp' alt='' draggable={false} fetchPriority='high' />
      </picture>
      <img className='q-logo' src='/ui/logo.webp' alt='instagib' width={760} height={266} draggable={false} />
      <span className='q-busy' aria-hidden='true'><i /><i /><i /></span>
    </div>
  );
}
