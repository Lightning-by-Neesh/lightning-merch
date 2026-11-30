'use strict';

// IDs and codes also identify existing saved carts and product bookmarks.
// Photos belong only to the detail view. See README for an example.
const topSizes = ['S', 'M', 'L', 'XL'];
const boltCollection = [
  { id: 5, name: 'Tee', glow: '#243f55', sizes: topSizes, price: null, photos: [] },
  { id: 0, name: 'Tank', glow: '#503139', sizes: topSizes, price: null, photos: [] },
  { id: 3, name: 'Socks', glow: '#394641', sizes: ['One size'], price: null, photos: [] }
].map(product => {
  const number = String(product.id + 1);
  return {
    ...product,
    code: 'LBN-' + number.padStart(3, '0'),
    art: 'products/' + number.padStart(2, '0') + '.png?v=bolt1'
  };
});
