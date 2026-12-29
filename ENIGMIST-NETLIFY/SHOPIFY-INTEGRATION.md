# ENIGMIST Shopify integration — pre-launch test branch

The existing HTML, styling, Cloudflare configuration, and branding are kept. The
catalogue reads Shopify product titles, actual AUD prices, availability, images,
descriptions and product variants. The bag stores Shopify variant IDs locally
and sends a cartCreate request only when the local checkout button is pressed.
Shopify hosts checkout; ENIGMIST never captures card information.

## Before testing

- Keep Shopify Payments **in test mode**, Online Store **private**, and Tapstitch
  submission **manual**. Do not submit test orders to Tapstitch.
- Publish the intended hoodie to both Online Store and Enigmist Headless, and
  confirm that it is the original product linked to Tapstitch (its current
  title may include "Copy"). Confirm variant prices are AUD 75 and size
  availability is correct. Do not duplicate the product just for this test.
- No private token, Admin API key, customer credentials or bank information
  belongs in this repository. The locked Shopify Online Store rejects tokenless requests. Configure the
  fresh Headless **public** Storefront access token in the local or generated
  `public/storefront-config.json` as `{"publicStorefrontToken":"YOUR_PUBLIC_TOKEN"}`.
  The repository contains an empty placeholder. This file is browser-readable;
  never use a private token. Do not commit your populated local config.
  For release, generate this file from a Cloudflare build setting.

## Local preview

From the repository root, run:
```
python -m http.server 8000 --bind 127.0.0.1 --directory ENIGMIST-NETLIFY/public
```
Open http://127.0.0.1:8000. Verify actual photos (front/back), product title,
available sizes, AUD 75 pricing, price totals, and descriptions/size tables.
Use Shopify's published test card only after checking test mode is on. The
localhost checkout creates a real Shopify cart and redirects to Shopify, but
is not itself proof of test-mode status. Do not run checkout if live payments
are enabled. Cancel any test order in Shopify; verify that Tapstitch did not
send it to production.

## Tests

```
node ENIGMIST-NETLIFY/tests/shopify-api.cjs
```

The adapter test uses mock Shopify API responses. Optional browser test
requires installed Playwright and Chromium:
```
node ENIGMIST-NETLIFY/tests/shopify-flow.cjs
```
A custom Chromium executable may be supplied with CHROME_PATH. Browser test
also intercepts all Shopify requests and does not contact the actual store.
The browser run was not completed in the implementation environment because
the Chromium binary was missing.

## Release gate

The branch deliberately disables checkout on non-localhost domains: it will not
automatically accept orders if merged. The main branch and Cloudflare route
configuration are unchanged. The Shopify API's actual availability, browser UI,
test checkout, receipt of the test order, and Tapstitch linkage all require
verification with the real store. Review the brand/collection naming, catalogue
publication and customer-facing policies before releasing. Activate live
checkout only after explicit approval and business/visa compliance confirmation.
