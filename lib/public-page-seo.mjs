/** Safe text for an application/ld+json script element, preserving the parsed data. */
export function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}

const positivePrice = value => Number.isFinite(value) && value > 0 && value <= 1000000;

/** Catalogue references and unconfirmed stock are not actual merchant offers. */
export function productStructuredData(product, image, description, url) {
  const result = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    brand: { '@type': 'Brand', name: product.brand || 'MMK Enterprises' },
    sku: product.catalogueCode || product.slug || '',
    image,
    description,
  };
  // Grouped variant prices can differ. Avoid publishing one misleading price
  // for the entire model group; a separate variant URL would be required.
  const variantsMatch = !product.variants?.length ||
    product.variants.every(variant => positivePrice(variant.price) && variant.price === product.price);
  if (product.approvedForSale === true && product.stockConfirmed === true &&
      product.pricePending !== true && !product.archived && !product.draft &&
      positivePrice(product.price) && variantsMatch &&
      Number.isSafeInteger(product.stock) && product.stock >= 0) {
    result.offers = {
      '@type': 'Offer',
      url,
      priceCurrency: 'INR',
      price: product.price,
      availability: 'https://schema.org/' + (product.stock > 0 ? 'InStock' : 'OutOfStock'),
    };
  }
  return result;
}

/** Redirect only known production hosts; local and preview HTTP remains usable. */
export function productionHttpsRedirect(request) {
  const url = new URL(request.url);
  if (url.protocol !== 'http:' || !['mmkenterprises.in', 'www.mmkenterprises.in'].includes(url.hostname)) return null;
  url.protocol = 'https:';
  url.port = '';
  return new Response(null, { status: 308, headers: { Location: url.toString() } });
}
