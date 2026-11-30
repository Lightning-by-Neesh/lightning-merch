'use strict';

// Numeric IDs preserve saved carts. Older bookmarks redirect to product names.
// Photos belong only to the detail view. See README for an example.
const topSizes = ['XS', 'S', 'M', 'L', 'XL'];
const boltCollection = [
  { id: 5, slug: 'tee', name: 'Tee', palette: ['var(--red-glow)', 'var(--red-wash)', 'var(--red)', '8% 18%'], sizes: topSizes, price: null, photos: [] },
  { id: 0, slug: 'tank', name: 'Tank', palette: ['var(--blue-glow)', 'var(--blue-wash)', 'var(--blue)', '92% 78%'], sizes: topSizes, price: null, photos: [] }
].map(product => {
  const number = String(product.id + 1);
  return {
    ...product,
    legacyHash: 'LBN-' + number.padStart(3, '0'),
    art: 'products/' + number.padStart(2, '0') + '.png?v=bolt2'
  };
});
