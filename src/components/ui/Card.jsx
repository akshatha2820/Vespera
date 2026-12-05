export function StatCard({ label, value, hint, icon: IconComponent, accent = false }) {
  return (
    <div
      className={[
        'rounded-md border p-5 shadow-xs transition-shadow hover:shadow-sm',
        accent ? 'border-gold/50 bg-ivory-secondary' : 'border-champagne bg-white',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-taupe">{label}</p>
          <p className="font-serif text-3xl font-semibold text-ink tabular-nums">{value}</p>
        </div>
        {IconComponent && (
          <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-ivory-secondary text-espresso">
            <IconComponent className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
        )}
      </div>
      {hint && <p className="mt-2 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function SectionCard({ title, subtitle, actions, className = '', children }) {
  return (
    <section
      className={`rounded-md border border-champagne bg-white shadow-xs ${className}`}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-champagne px-5 py-4">
          <div>
            {title && <h2 className="font-serif text-xl font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
