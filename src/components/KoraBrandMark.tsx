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
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-8 h-8',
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
          <linearGradient id="koraPrismDynamic" x1="5" y1="5" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style={{ stopColor: 'var(--kora-accent-hover)' }} />
            <stop offset="55%" style={{ stopColor: 'var(--kora-accent)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--kora-secondary)' }} />
          </linearGradient>
        </defs>
        <rect x="6" y="6" width="5.2" height="20" rx="2.6" fill="url(#koraPrismDynamic)" />
        <path
          d="M13.5 16L22.8 6.8C23.8 5.8 25.4 5.8 26.3 6.8C27.2 7.8 27.2 9.3 26.2 10.3L18.9 16L26.2 21.7C27.2 22.7 27.2 24.2 26.3 25.2C25.4 26.2 23.8 26.2 22.8 25.2L13.5 16Z"
          fill="url(#koraPrismDynamic)"
        />
      </svg>
    </span>
  );
}
