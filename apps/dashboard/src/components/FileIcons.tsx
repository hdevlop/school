import { cn } from 'najm-kit';

/** A written document as teachers know it: a white page with a blue W. */
export function WordFileIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-14 shrink-0 drop-shadow-sm', className)} aria-hidden>
      <path d="M14 3h20l9 9v31a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" fill="#fff" stroke="#b6c2d6" />
      <path d="M34 3v7a2 2 0 0 0 2 2h7" fill="#e3eaf5" stroke="#b6c2d6" strokeLinejoin="round" />
      <path d="M31 19h8M31 24h8M31 29h8M31 34h8" stroke="#8fb0e3" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="3" y="15" width="24" height="24" rx="2.5" fill="#1f5bb5" />
      <path d="m8 21 3.4 12L15 22.5 18.6 33 22 21" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A folder in the yellow a computer gives it. */
export function FolderFileIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-14 shrink-0 drop-shadow-sm', className)} aria-hidden>
      <path d="M4 11a3 3 0 0 1 3-3h11l5 5h18a3 3 0 0 1 3 3v21a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z" fill="#e5a823" />
      <path d="M4 19a2 2 0 0 1 2-2h36a2 2 0 0 1 2 2v18a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z" fill="#ffd35c" />
    </svg>
  );
}

/** Any other file: a white page with its type on a band of its own colour. */
export function TypedFileIcon({ type, color, className }: { type: string; color: string; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-14 shrink-0 drop-shadow-sm', className)} aria-hidden>
      <path d="M12 3h18l9 9v31a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" fill="#fff" stroke="#b6c2d6" />
      <path d="M30 3v7a2 2 0 0 0 2 2h7" fill="#e3eaf5" stroke="#b6c2d6" strokeLinejoin="round" />
      <rect x="5" y="22" width="32" height="14" rx="2.5" fill={color} />
      <text x="21" y="32.4" textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="Arial, sans-serif" fill="#fff">{type}</text>
    </svg>
  );
}
