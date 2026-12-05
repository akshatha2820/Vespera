const TONES = {
  neutral: 'bg-champagne text-espresso',
  success: 'bg-semantic-success/15 text-semantic-success border border-semantic-success/30',
  warning: 'bg-semantic-warning/15 text-semantic-warning border border-semantic-warning/30',
  error: 'bg-semantic-error/15 text-semantic-error border border-semantic-error/30',
  info: 'bg-semantic-info/15 text-semantic-info border border-semantic-info/30',
  gold: 'bg-gold/20 text-gold-deep border border-gold/40',
  espresso: 'bg-espresso text-ivory',
};

export function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span
      className={[
        'inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-medium capitalize',
        TONES[tone] ?? TONES.neutral,
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}
