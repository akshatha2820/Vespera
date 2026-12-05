import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary:
    'bg-forest-800 text-cream-50 hover:bg-forest-600 shadow-xs',
  accent:
    'sf-gradient-gold text-forest-900 hover:brightness-105 shadow-xs font-semibold',
  outline:
    'bg-transparent border border-forest-800 text-forest-800 hover:bg-forest-800 hover:text-cream-50',
  ghost:
    'bg-transparent text-forest-800 hover:text-forest-600 px-1',
};

const SIZES = {
  sm: 'h-10 px-5 text-sm',
  md: 'h-[52px] px-7 text-[15px]',
};

export const StoreButton = forwardRef(function StoreButton(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    fullWidth = false,
    to,
    className = '',
    type = 'button',
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || loading;
  const classes = [
    'inline-flex items-center justify-center gap-2 rounded-pill font-sans font-medium tracking-[0.02em] transition-all duration-200',
    'min-h-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-sf-gold-700 focus-visible:outline-offset-2',
    isDisabled ? 'opacity-45 cursor-not-allowed pointer-events-none' : 'cursor-pointer active:scale-[0.98]',
    fullWidth ? 'w-full' : '',
    VARIANTS[variant] ?? VARIANTS.primary,
    variant === 'ghost' ? '' : SIZES[size] ?? SIZES.md,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (to && !isDisabled) {
    return (
      <Link ref={ref} to={to} className={classes} {...rest}>
        {children}
      </Link>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-disabled={isDisabled || undefined}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
});
