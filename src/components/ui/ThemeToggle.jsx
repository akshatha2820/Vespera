import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

/**
 * Accessible Light / Dark theme switch supporting Storefront and Admin/Staff variants.
 */
export function ThemeToggle({ variant = 'storefront', showLabel = false, className = '' }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  const styleByVariant = {
    storefront:
      'inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-cream-300 bg-cream-50/80 px-2.5 text-xs font-medium text-sf-ink-900 hover:border-sf-gold-700 hover:bg-cream-200/70 transition-colors',
    console:
      'inline-flex h-9 items-center justify-center gap-1.5 rounded-sm border border-sand bg-white px-2.5 text-xs font-medium text-espresso hover:bg-champagne/40 transition-colors',
    ghost:
      'inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-cream-300/80 bg-cream-50 px-3 text-xs font-medium text-sf-ink-900 hover:border-forest-800 transition-colors',
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      className={`${styleByVariant[variant] || styleByVariant.storefront} ${className}`.trim()}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-sf-gold-500" aria-hidden="true" strokeWidth={1.75} />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" strokeWidth={1.75} />
      )}
      {showLabel && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
    </button>
  );
}
