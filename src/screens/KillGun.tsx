// The railgun from the side, between killer and victim: the outline of the real
// one (gun-geometry.ts, 100 to the metre) with its four coils a little bolder,
// so they still count at 60 px. It points at the victim.
import './player.css';

export function KillGun({ className = '' }: { className?: string }) {
  return (
    <svg className={`x-gun ${className}`} viewBox='0 0 138 38' aria-hidden='true'>
      <path d='M0 4h6v1h13V3.500h50V13h6.500v9.500H60V17H45.500L39.500 38H27l5.500-21H26L6 21.500V26H0zM6 10v6.500l15-3.300V10z' fillRule='evenodd' />
      <path d='M71 6h8.500V.5H86V6h3.500V.5H96V6h3.500V.5h6.500V6h3.500V.5h6.500V6h4V3h18v3.500h-6.500v6H138V16h-18v-3h-4v5.500h-6.500V13H106v5.500h-6.500V13H96v5.500h-6.500V13H86v5.500h-6.500V13H71z' />
    </svg>
  );
}
