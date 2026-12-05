/**
 * Smooth organic wave edge dividing the hero from the cream content sheet (DESIGN.md §8.5).
 */
export function WaveEdge({ className = '', fillClass = 'fill-cream-100' }) {
  return (
    <div aria-hidden="true" className={`w-full overflow-hidden leading-none ${className}`}>
      <svg
        viewBox="0 0 1440 72"
        preserveAspectRatio="none"
        style={{ fill: 'var(--sf-cream-100)' }}
        className={`block h-10 sm:h-14 md:h-16 w-full ${fillClass}`}
      >
        <path d="M0,48 C280,0 560,72 900,32 C1140,4 1320,24 1440,44 L1440,72 L0,72 Z" />
      </svg>
    </div>
  );
}
