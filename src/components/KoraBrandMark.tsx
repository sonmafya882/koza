interface KoraBrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<KoraBrandMarkProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-lg',
  sm: 'w-8 h-8 rounded-xl',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-12 h-12 rounded-2xl',
  xl: 'w-16 h-16 rounded-[20px]',
};

const SVG_SIZES: Record<NonNullable<KoraBrandMarkProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4.5 h-4.5',
  md: 'w-5.5 h-5.5',
  lg: 'w-7 h-7',
  xl: 'w-9 h-9',
};

export function KoraBrandMark({ size = 'md', className = '' }: KoraBrandMarkProps) {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 bg-gradient-to-br from-[var(--kora-elevated)] via-[var(--kora-surface)] to-[var(--kora-canvas)] border border-[var(--kora-accent-ring)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_-8px_var(--kora-accent-glow)] ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        className={SVG_SIZES[size]}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="koraKMarkGrad" x1="6" y1="5" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style={{ stopColor: 'var(--kora-accent-hover)' }} />
            <stop offset="55%" style={{ stopColor: 'var(--kora-accent)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--kora-secondary)' }} />
          </linearGradient>
        </defs>
        <path
          d="M9 6.5V25.5M23.5 6.5L11.5 16.5L23.5 25.5"
          stroke="url(#koraKMarkGrad)"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
