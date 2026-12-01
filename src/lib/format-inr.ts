/**
 * Pure Indian Rupee (INR) integer-paise formatting and SPA route resolution.
 * All commerce money values are stored in integer minor units (paise) to avoid
 * IEEE-754 floating-point drift (100 paise = ₹1).
 */

const INR_WHOLE_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INR_FRACTION_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInrMinor(minorPaise: number, options?: { alwaysShowPaise?: boolean }): string {
  if (!Number.isInteger(minorPaise)) {
    throw new RangeError(`Expected integer paise value, received: ${minorPaise}`);
  }

  const isNegative = minorPaise < 0;
  const absPaise = Math.abs(minorPaise);
  const hasPaise = absPaise % 100 !== 0;
  const rupees = absPaise / 100;

  const formatted =
    hasPaise || options?.alwaysShowPaise
      ? INR_FRACTION_FORMATTER.format(rupees)
      : INR_WHOLE_FORMATTER.format(rupees);

  return `${isNegative ? '-' : ''}₹${formatted}`;
}

export type AppRoute =
  | { view: 'storefront-home' }
  | { view: 'storefront-shop'; category?: string }
  | { view: 'storefront-collection'; slug: string }
  | { view: 'storefront-product'; slug: string }
  | { view: 'storefront-journal' }
  | { view: 'storefront-journal-article'; slug: string }
  | { view: 'storefront-policy'; slug: string }
  | { view: 'storefront-track'; orderNumber?: string }
  | { view: 'not-found'; path: string }
  | { view: 'checkout' }
  | { view: 'account' }
  | { view: 'admin'; moduleSlug: string }
  | { view: 'downloads' };

export function parseAppRoute(pathname: string, search = ''): AppRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (cleanPath === '/' || cleanPath === '') {
    return { view: 'storefront-home' };
  }

  if (cleanPath === '/shop' || cleanPath === '/collections') {
    const category = params.get('category') || undefined;
    return { view: 'storefront-shop', category };
  }

  if (cleanPath.startsWith('/collections/')) {
    const slug = decodeURIComponent(cleanPath.slice('/collections/'.length));
    if (slug.trim().length > 0) {
      return { view: 'storefront-collection', slug };
    }
  }

  if (cleanPath.startsWith('/product/')) {
    const slug = decodeURIComponent(cleanPath.slice('/product/'.length));
    if (slug.trim().length > 0) {
      return { view: 'storefront-product', slug };
    }
  }

  if (cleanPath === '/journal') {
    return { view: 'storefront-journal' };
  }

  if (cleanPath.startsWith('/journal/')) {
    const slug = decodeURIComponent(cleanPath.slice('/journal/'.length));
    if (slug.trim().length > 0) {
      return { view: 'storefront-journal-article', slug };
    }
  }

  if (cleanPath === '/policies') {
    return { view: 'storefront-policy', slug: 'shipping-dispatch' };
  }

  if (cleanPath.startsWith('/policies/')) {
    const slug = decodeURIComponent(cleanPath.slice('/policies/'.length));
    if (slug.trim().length > 0) {
      return { view: 'storefront-policy', slug };
    }
  }

  if (cleanPath === '/track') {
    const orderNumber = params.get('order')?.trim() || undefined;
    return { view: 'storefront-track', ...(orderNumber ? { orderNumber } : {}) };
  }

  if (cleanPath === '/checkout') {
    return { view: 'checkout' };
  }

  if (cleanPath === '/account') {
    return { view: 'account' };
  }

  if (cleanPath === '/admin') {
    return { view: 'admin', moduleSlug: 'overview' };
  }

  if (cleanPath.startsWith('/admin/')) {
    const moduleSlug = decodeURIComponent(cleanPath.slice('/admin/'.length)) || 'overview';
    return { view: 'admin', moduleSlug };
  }

  if (cleanPath === '/downloads') {
    return { view: 'downloads' };
  }

  return { view: 'not-found', path: cleanPath };
}
