/**
 * Signature Vespera Arch primitive (DESIGN.md §9.6).
 * Renders a true semicircular arch top with soft bottom radius.
 */
export function ArchFrame({
  children,
  className = '',
  goldOutline = false,
  aspect = 'aspect-[4/5]',
}) {
  return (
    <div className={`relative ${aspect} ${className}`}>
      {goldOutline && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 sm:-inset-3 sf-arch-shape border-[1.5px] border-sf-gold-500/80"
        />
      )}
      <div className="relative h-full w-full overflow-hidden sf-arch-shape">{children}</div>
    </div>
  );
}
