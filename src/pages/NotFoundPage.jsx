import { ArchFrame } from '@/components/storefront/ArchFrame';
import { StoreButton } from '@/components/storefront/StoreButton';
import { RouteMeta } from '@/components/storefront/RouteMeta';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-xl px-5 py-20 text-center space-y-6">
      <RouteMeta title="Page Not Found" noindex />
      <div className="mx-auto w-44">
        <ArchFrame goldOutline aspect="aspect-[3/4]">
          <div className="h-full w-full bg-cream-200 flex items-center justify-center">
            <span className="font-serif text-5xl text-forest-800">404</span>
          </div>
        </ArchFrame>
      </div>
      <div className="space-y-2">
        <h1 className="font-serif text-4xl font-medium text-sf-ink-900">Page Not Found</h1>
        <p className="text-sm text-sf-ink-600">
          The scent or page you are looking for could not be found.
        </p>
      </div>
      <StoreButton to="/" variant="primary">
        Return to Vespera
      </StoreButton>
    </section>
  );
}
