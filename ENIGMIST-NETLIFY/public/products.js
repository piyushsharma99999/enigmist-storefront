// ENIGMIST — Shopify Storefront API (public catalogue).
// The locked Online Store requires the Headless public Storefront access token.
// Read it from the local/deployment storefront-config.json; no token is committed.
// Keep private tokens and Admin API credentials out of browser code.
const ENIGMIST_SHOPIFY = Object.freeze({
  shop: 'pb020b-jd.myshopify.com',
  apiVersion: '2026-10',
  country: 'AU',
  // Shopify controls payment test mode. Only allow the brand domains and local development.
  checkoutEnabled: (location.protocol === 'https:' && ['enigmist.com', 'www.enigmist.com'].includes(location.hostname)) || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
});
const SHOPIFY_URL = 'https://' + ENIGMIST_SHOPIFY.shop + '/api/' + ENIGMIST_SHOPIFY.apiVersion + '/graphql.json';
const PRODUCT_VARIANT = `
  id title availableForSale selectedOptions { name value }
  price { amount currencyCode }
  image { url altText }
`;
const PRODUCT_FIELDS = `
  id handle title description descriptionHtml productType availableForSale
  images(first: 12) { nodes { url altText } }
  variants(first: 20) {
    nodes { ${PRODUCT_VARIANT} }
    pageInfo { hasNextPage endCursor }
  }
`;

let publicTokenPromise;
function getPublicStorefrontToken() {
  if (!publicTokenPromise) publicTokenPromise = (async () => {
    // This file is intentionally browser-readable. Never place a private token in it.
    const response = await fetch('storefront-config.json', {
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000)
    });
    if (response.status === 404) return '';
    if (!response.ok) throw new Error('Storefront configuration could not load.');
    const config = await response.json();
    const token = String(config.publicStorefrontToken || '').trim();
    if (token && (!/^[A-Za-z0-9_-]{16,128}$/.test(token) ||
         /^(shpat_|shpca_|shpss_|shpua_|shppa_)/i.test(token))) {
      throw new Error('Invalid public Storefront token format. Do not use a private or Admin token.');
    }
    return token;
  })().catch(error => { publicTokenPromise = undefined; throw error; });
  return publicTokenPromise;
}

async function shopifyRequest(query, variables = {}) {
  const token = await getPublicStorefrontToken();
  const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
  if (token) headers['X-Shopify-Storefront-Access-Token'] = token;
  const response = await fetch(SHOPIFY_URL, {
    method: 'POST', headers,
    body: JSON.stringify({query, variables}),
    signal: AbortSignal.timeout(15000),
    credentials: 'omit',
    cache: 'no-store'
  });
  let json;
  try { json = await response.json(); } catch {}
  if (!response.ok || json?.errors?.length || !json?.data) {
    const detail = json?.errors?.[0]?.message || json?.errors?.[0]?.extensions?.code;
    // Do not echo the token even if an upstream error ever includes it.
    const message = detail ? String(detail) : '';
    const safeMessage = token ? message.split(token).join('[redacted]') : message;
    throw new Error((!response.ok ? 'Shopify returned HTTP ' + response.status + ': ' : '') +
      (safeMessage || 'Shopify returned no data.'));
  }
  return json.data;
}

function safeShopifyImage(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (parsed.protocol === 'https:' && !parsed.port && !parsed.username && !parsed.password &&
        (host === 'cdn.shopify.com' || host === 'cdn.shopifycdn.net' ||
         host === ENIGMIST_SHOPIFY.shop || host === 'enigmist.com' || host === 'www.enigmist.com')) {
      return parsed.href;
    }
  } catch {}
  return '';
}

function safeCheckoutUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (parsed.protocol === 'https:' && !parsed.port && !parsed.username && !parsed.password &&
        (host === ENIGMIST_SHOPIFY.shop || host === 'checkout.shopify.com' ||
         host === 'shop.app' || host === 'checkout.shop.app')) return parsed.href;
  } catch {}
  throw new Error('Shopify returned an unexpected checkout destination.');
}

function normaliseImage(image) {
  const url = safeShopifyImage(image?.url);
  return url ? {url, alt: String(image.altText || '')} : null;
}

function normaliseVariant(v) {
  const amount = Number(v?.price?.amount);
  if (!/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(v?.id || '') ||
      !Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(v?.price?.currencyCode || '')) return null;
  return {
    id: v.id, title: String(v.title || ''),
    options: Array.isArray(v.selectedOptions) ? v.selectedOptions.map(o => ({
      name: String(o.name || ''), value: String(o.value || '')
    })) : [],
    available: v.availableForSale === true,
    price: amount, currency: v.price.currencyCode, image: normaliseImage(v.image)
  };
}

function normaliseProduct(p) {
  if (!p?.handle || !p?.title) return null;
  const variants = p.variants.nodes.map(normaliseVariant).filter(Boolean);
  const name = String(p.title);
  const kind = String(p.productType || '');
  const search = (kind + ' ' + name).toLowerCase();
  const type = /hoodie|hooded/.test(search) ? 'Hoodie' :
    /t[ -]?shirt|\btee\b/.test(search) ? 'T-shirt' : kind || 'Other';
  const images = p.images.nodes.map(normaliseImage).filter(Boolean);
  for (const variant of variants) if (variant.image && !images.some(i => i.url === variant.image.url)) images.push(variant.image);
  return {
    id: String(p.id), handle: String(p.handle), name, type,
    description: String(p.description || ''), descriptionHtml: String(p.descriptionHtml || ''),
    available: p.availableForSale === true && variants.some(v => v.available),
    images, variants
  };
}

async function loadShopifyCatalogue() {
  const query = `query Catalogue($cursor: String, $country: CountryCode)
    @inContext(country: $country) {
    products(first: 6, after: $cursor) {
      nodes { ${PRODUCT_FIELDS} }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const products = [];
  let cursor = null;
  // Paginate products and variant options so a later drop is not truncated.
  do {
    const data = await shopifyRequest(query, {cursor, country: ENIGMIST_SHOPIFY.country});
    const connection = data.products;
    for (const p of connection.nodes) {
      let page = p.variants.pageInfo;
      while (page.hasNextPage) {
        const more = await shopifyRequest(`query MoreVariants($id: ID!, $cursor: String, $country: CountryCode)
          @inContext(country: $country) {
            node(id: $id) { ... on Product { variants(first: 30, after: $cursor) {
              nodes { ${PRODUCT_VARIANT} } pageInfo { hasNextPage endCursor }
            } } }
          }`, {id: p.id, cursor: page.endCursor, country: ENIGMIST_SHOPIFY.country});
        const batch = more.node.variants;
        p.variants.nodes.push(...batch.nodes);
        if (batch.pageInfo.hasNextPage && batch.pageInfo.endCursor === page.endCursor) throw new Error('Variant pagination did not advance.');
        page = batch.pageInfo;
      }
      const product = normaliseProduct(p);
      if (product) products.push(product);
    }
    const next = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
    if (connection.pageInfo.hasNextPage && (!next || next === cursor)) throw new Error('Catalogue pagination did not advance.');
    cursor = next;
  } while (cursor);
  return products;
}

async function createShopifyCheckout(lines) {
  if (!ENIGMIST_SHOPIFY.checkoutEnabled) throw new Error('Checkout is not open on this storefront yet.');
  if (!Array.isArray(lines) || !lines.length || lines.some(line =>
      !/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(line.merchandiseId) ||
      !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 10)) {
    throw new Error('Invalid shopping bag. Please review your selections.');
  }
  const data = await shopifyRequest(`mutation CreateCart($input: CartInput!, $country: CountryCode)
    @inContext(country: $country) {
      cartCreate(input: $input) {
        cart { checkoutUrl totalQuantity }
        userErrors { field message }
        warnings { code message }
      }
    }`, {country: ENIGMIST_SHOPIFY.country, input: {
      lines, buyerIdentity: {countryCode: ENIGMIST_SHOPIFY.country}
    }});
  const result = data.cartCreate;
  if (result.userErrors?.length) throw new Error(result.userErrors.map(e => e.message).join(' '));
  if (result.warnings?.length) throw new Error(result.warnings.map(e => e.message).join(' '));
  if (!result.cart || result.cart.totalQuantity !== lines.reduce((n, line) => n + line.quantity, 0)) {
    throw new Error('The Shopify bag has changed. Please review your selections.');
  }
  return safeCheckoutUrl(result.cart.checkoutUrl);
}
