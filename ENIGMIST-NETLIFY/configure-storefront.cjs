// Run before Cloudflare publishes assets. This value is public in the browser.
const fs = require('node:fs');
const path = require('node:path');

async function configure(token, request = fetch) {
  token = (token || '').trim();
  if (!/^[a-f0-9]{32}$/i.test(token)) {
    throw Error('Set SHOPIFY_PUBLIC_STOREFRONT_TOKEN to the 32-character public Headless token in Cloudflare Build variables.');
  }
  const result = await request('https://pb020b-jd.myshopify.com/api/2026-10/graphql.json', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {'Content-Type':'application/json', 'X-Shopify-Storefront-Access-Token':token},
    body: JSON.stringify({query:'query CheckProducts @inContext(country: AU) { products(first: 50) { nodes { availableForSale } } }'})
  });
  if (!result.ok) throw Error('Shopify catalogue check failed. HTTP ' + result.status);
  const payload = await result.json();
  if (payload.errors?.length || !payload.data?.products?.nodes?.some(p=>p.availableForSale)) {
    throw Error('No sellable product in the first 50 results. Check Headless publication, AU availability and inventory.');
  }
  return JSON.stringify({publicStorefrontToken:token}) + '\n';
}
module.exports = configure;
if (require.main === module) {
  configure(process.env.SHOPIFY_PUBLIC_STOREFRONT_TOKEN).then(json=>{
    fs.writeFileSync(path.join(__dirname,'public','storefront-config.json'),json);
    console.log('Shopify catalogue verified and public configuration generated.');
  }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
