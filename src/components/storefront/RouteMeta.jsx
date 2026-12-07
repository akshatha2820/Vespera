import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { buildAppUrl } from '@/lib/appUrl';

function setMetaTag(attrName, attrValue, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Sets per-route document title, meta description, Open Graph tags, canonical link, and robots policy.
 */
export function RouteMeta({ title, description, noindex = false }) {
  const { pathname } = useLocation();

  useEffect(() => {
    const fullTitle = title ? `${title} | Vespera` : 'Vespera — Luxury Editorial Fragrances';
    document.title = fullTitle;

    const desc =
      description ||
      'Discover Vespera signature Extrait de Parfum, Eau de Parfum, 10 ml travel atomizers, and discovery sample sets crafted for India.';
    setMetaTag('name', 'description', desc);
    setMetaTag('property', 'og:title', fullTitle);
    setMetaTag('property', 'og:description', desc);
    setMetaTag('property', 'og:type', 'website');

    let robots = document.head.querySelector('meta[name="robots"]');
    if (noindex) {
      setMetaTag('name', 'robots', 'noindex, nofollow');
    } else if (robots) {
      robots.setAttribute('content', 'index, follow');
    }

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', buildAppUrl(pathname));
  }, [title, description, noindex, pathname]);

  return null;
}
