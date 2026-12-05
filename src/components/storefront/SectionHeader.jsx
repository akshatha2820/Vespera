import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

/**
 * Editorial section header with flanking gold/ink hairlines (DESIGN.md §4.4 & §5.3).
 */
export function SectionHeader({ eyebrow, title, actionLabel, actionTo, align = 'center' }) {
  if (align === 'left') {
    return (
      <div className="space-y-3">
        {eyebrow && (
          <p className="text-xs font-medium uppercase tracking-[0.24em] text-sf-gold-700">
            {eyebrow}
          </p>
        )}
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] font-medium leading-[1.15] text-sf-ink-900">
          {title}
        </h2>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center text-center space-y-3">
      {eyebrow && (
        <div className="flex items-center justify-center gap-4">
          <span className="hidden sm:block h-px w-16 md:w-24 bg-sf-gold-500/45" aria-hidden="true" />
          <p className="text-xs font-medium uppercase tracking-[0.26em] text-sf-gold-700">
            {eyebrow}
          </p>
          <span className="hidden sm:block h-px w-16 md:w-24 bg-sf-gold-500/45" aria-hidden="true" />
        </div>
      )}
      <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] font-medium leading-[1.15] text-sf-ink-900">
        {title}
      </h2>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="md:absolute md:right-0 md:bottom-1 inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:text-forest-600 transition-colors"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
