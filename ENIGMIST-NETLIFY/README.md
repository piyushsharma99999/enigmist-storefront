# ENIGMIST — UNDECODED

Static public pre-launch storefront with two concept products: Cipher and Signature.
No actual orders, payments or customer personal information are collected.
The preview bag and wishlist use the visitor's browser local storage.

## Local editing (Windows + VS Code)

1. Extract the ZIP and open this project directory in VS Code.
2. Edit the files under `public/`.
3. Preview `public/index.html` in a browser or using a local static web server.
   For a local server you can use VS Code's Live Server extension if installed.
   No Node.js or npm is needed for this site.

## GitHub and Netlify

1. Create a new PRIVATE GitHub repository, such as `enigmist-storefront`.
2. Upload this project's CONTENTS (not the ZIP); keep the `public/` folder intact.
3. In Netlify, import this specific GitHub repository.
4. Deploy main branch with no build command; Publish directory: `public`.
   The included `netlify.toml` already declares this directory.
5. Verify the Netlify deployment and HTTPS before attaching your domain.
6. Add `enigmist.com` under Domain management. Keep external DNS at
   Namecheap; follow Netlify's exact DNS instructions.
7. Verify the two products, images, search, filter, details, preview bag and
   SSL certificate at the finished domain.

Do not reuse DNS records from a different hosting provider. Do not remove
unrelated mail or verification records. Retain the current preview until
the new Netlify deployment and custom domain are tested.

## Security configuration

`public/_headers` is a Netlify-specific static HTTP response headers file.
It adds a restrictive Content Security Policy and common protective headers.
The policy intentionally blocks third-party resources and form submissions;
review it before integrating any payment provider, analytics or fulfillment API.
Never put private API keys or customer data in frontend JavaScript, public
files, or GitHub. Enable multi-factor authentication on registrar, GitHub,
hosting and commerce accounts. No formal penetration test or payment-security
certification has been performed. This is not a commerce-ready backend.

## Files

- `public/index.html`: Homepage.
- `public/product.html`: Product-detail template.
- `public/style.css`: Storefront styles and responsive layout.
- `public/products.js`: Current two-product catalogue.
- `public/script.js`: Filters, search, product details, local wishlist and demo bag.
- `public/images/`: Product mockups and branding.
- `public/_headers`: Netlify security headers.
- `netlify.toml`: Netlify publish-directory configuration.
