# ENIGMIST Shopify deployment

Set SHOPIFY_PUBLIC_STOREFRONT_TOKEN in Cloudflare Workers & Pages → enigmist-storefront → Settings → Build → Build variables and secrets. Use the public Storefront API token for the Headless storefront where the products are published. It is browser-readable. Never supply an Admin or private token. Keep the repository copy of public/storefront-config.json empty.

Deploy from the repository root with npx wrangler deploy. The Wrangler build command queries the AU catalogue before generating storefront-config.json. Missing, invalid or refused tokens and no saleable products among the first 50 fail the build. Review any build errors before retrying. Do not commit the generated file.

Use node ENIGMIST-NETLIFY/tests/shopify-api.cjs for mocked adapter and build checks. The optional shopify-flow.cjs suite requires Playwright with Chromium. For local development serve ENIGMIST-NETLIFY/public on localhost after configuring the public token.

Checkout is enabled on the HTTPS apex and www domains and locally. Shopify controls whether real transactions are accepted across all of them. For testing, keep Shopify Payments in test mode and Tapstitch submission manual. Verify the correct hoodie, size, AUD price, delivery cost and Shopify checkout on the deployed site. Do not submit a test order to production. Review payment status, policies and fulfillment before opening sales. Once test mode is off, local checkout can also create real orders.
