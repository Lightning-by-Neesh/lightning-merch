# Lightning production handoff

WooCommerce owns product records, price, current stock, checkout, payment, tax, shipping, order status and refunds. The Bolt Space storefront retains the existing design and reads WooCommerce product data on the production domain. GitHub Pages serves the non-transactional preview.

## Install and configure

1. Run `./scripts/package-woocommerce.sh /absolute/path/lightning-commerce.zip`. Install the ZIP in a commercial WordPress site with WooCommerce active. Use HTTPS and keep an isolated staging copy.
2. Create a named Shop Manager account for Neesh. Share the site's `/wp-admin/admin.php?page=lightning` URL. The native WordPress login protects the dashboard. The dashboard links to products, variations and stock, orders and refunds, coupons, reporting and WooCommerce settings. Keep administrator privileges for the operator who manages plugins, users and the storefront connection.
3. Create two published variable products, one per piece. Use a single variation attribute named **Size** with one unique value per SKU. WooCommerce accepts either the global Size attribute or a local Size attribute. Set their prices, photos, descriptions, SKU and available pre-order allocation. WooCommerce owns backorder settings and stock policy.
4. Create four published WordPress pages for Delivery & Returns, Privacy, Terms and Contact using Lightning's approved terms. Select the privacy and terms pages in WordPress/WooCommerce settings as appropriate. Confirm that checkout shows the approved terms, applicable taxes and shipping charges, and that the order-confirmation email records the dispatch estimate.
5. In **Lightning → Storefront connection**, an administrator enters the two product IDs and four page IDs. Launch URL is `/?lightning_store=1` on the WordPress host. Exclude this route, AJAX, native checkout and account pages from public caching. Storefront and checkout must use the same scheme, hostname and port.
6. On staging, test payable sizes, sold-out sizes, duplicates, checkout totals, gateway approvals and declines, a return from the hosted payment page, receipt and refund. Then enable the Lightning checkout switch and the approved live WooCommerce gateway in production. Verify a live low-value order and refund with the merchant's permission.

The bridge uses the native WooCommerce session and validates product variations on the server before handing off to checkout. The Bolt Space selection replaces the active WooCommerce cart on handoff. This is intended for Lightning's dedicated store. WooCommerce revalidates stock and computes final totals. The admin dashboard does not collect card data or store gateway secrets.

## Policy review and open decisions

Keep all four customer links. Contact covers the direct support route. Delivery & Returns explains the order process and remedies. Terms covers the seller, order and payment. Privacy covers data collection and use. FOA, Pepper Street and Carnage each give customers a specific support channel and return process. Their deadlines, courier costs and store-credit terms belong to those businesses.

- [FOA contact](https://foaclothing.com/pages/contact) and [refund policy](https://foaclothing.com/en-global/policies/refund-policy)
- [Pepper Street shipping and returns](https://pepperstreet.co/pages/shipping-returns) and [order FAQs](https://pepperstreet.co/pages/faqs)
- [Carnage returns](https://incarnage.com/policies/refund-policy) and [shipping](https://incarnage.com/policies/shipping-policy)

Sri Lanka's [Consumer Affairs Authority Direction 91](https://documents.gov.lk/view/extra-gazettes/2023/5/2332-15_E.pdf) sets requirements for online goods sales at the browsing, confirmation and after-sale stages. Record the legal seller, business address and registration as applicable, monitored contact and complaints route, product details, price and all fees, delivery estimates, cancellations, exchanges, refunds and after-sales redress. Give customers an editable order review and a durable order confirmation.

The [Data Protection Authority's commencement summary](https://www.dpa.gov.lk/Background) identifies 1 January 2027 for sections 2 and 3 and Parts I and III of the PDPA. Check the latest commencement status at launch. Publish the actual controller and contact details, checkout data fields, purpose and applicable lawful basis, provider recipients, overseas processing arrangements, retention and the privacy request process. Update the public notice from its preview-specific GitHub and Instagram disclosures to match the real WordPress host, gateway, courier and email provider.

Neesh must still approve seller/payment details, sizes and prices, allocation limits and dispatch, delivery areas and charges, change-of-mind versus faulty-item handling, return postage and deadlines, refund method and timing, and the support inbox. Confirm the pending JA Jayagiri Sans Regular webfont licence and file before replacing the fallback.
