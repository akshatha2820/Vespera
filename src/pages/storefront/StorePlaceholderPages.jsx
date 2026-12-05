import { useParams } from 'react-router-dom';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

export function StorePlaceholderPage({ title, subtitle, noindex = false }) {
  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-16 space-y-6">
      <RouteMeta title={title} description={subtitle} noindex={noindex} />
      <div className="rounded-md border border-cream-300 bg-cream-50 p-8 sm:p-12 space-y-4 shadow-sf-card">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-sf-gold-700">
          Vespera Storefront · Milestone Foundation
        </p>
        <h1 className="font-serif text-4xl font-medium text-sf-ink-900">{title}</h1>
        <p className="text-base text-sf-ink-600 max-w-2xl">{subtitle}</p>
        <StoreButton to="/" variant="outline" size="sm">
          Return Home
        </StoreButton>
      </div>
    </section>
  );
}

export function StaticContentPage() {
  const { slug } = useParams();
  const { contentSections, store } = useStoreConfig();
  const section = contentSections.find((s) => s.section_key === slug);

  const fallbackTitle = (slug || 'Page').replace(/-/g, ' ');
  const isOwnerPlaceholder = String(section?.body || '').includes('[OWNER TO PROVIDE]');

  return (
    <section className="mx-auto max-w-3xl px-5 py-16 space-y-6">
      <RouteMeta title={section?.title || fallbackTitle} />
      <article className="rounded-md border border-cream-300 bg-cream-50 p-8 sm:p-12 space-y-5 shadow-sf-card">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-sf-gold-700">
          Vespera Information
        </p>
        <h1 className="font-serif text-4xl font-medium capitalize text-sf-ink-900">
          {section?.title || fallbackTitle}
        </h1>
        {section?.body ? (
          <div className="space-y-4 text-base text-sf-ink-600 leading-relaxed whitespace-pre-line">
            {section.body}
          </div>
        ) : (
          <p className="text-base text-sf-ink-600">
            This page is pending Phase 2 SQL setup and owner-confirmed content in Admin → Banners &amp; Content.
          </p>
        )}
        {isOwnerPlaceholder && (
          <p className="rounded-sm border border-sf-gold-500/40 bg-cream-200/70 p-3 text-xs text-sf-ink-900">
            Notice: Legal/editorial copy marked <code>[OWNER TO PROVIDE]</code> must be finalized in
            Admin before live store launch.
          </p>
        )}
        {slug === 'contact-vespera' && (store.store_email || store.store_phone) && (
          <div className="border-t border-cream-300 pt-4 text-sm text-sf-ink-900 space-y-1">
            {store.store_email && <p>Email: {store.store_email}</p>}
            {store.store_phone && <p>Phone: {store.store_phone}</p>}
          </div>
        )}
      </article>
    </section>
  );
}
