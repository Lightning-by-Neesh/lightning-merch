export const sizes = ['XS', 'S', 'M', 'L', 'XL'];

export const products = [
  {
    id: 5, slug: 'tee', name: 'Tee', palette: 'red',
    art: '/assets/tee-sketch-v3.svg', priceLkr: 3500,
    photos: [
      { src: '/products/lightning-tee-front.webp', thumbnail: '/products/lightning-tee-front-thumb.webp', alt: 'Front of the red and blue Lightning tee', label: 'Front' },
      { src: '/products/lightning-tee-back.webp', thumbnail: '/products/lightning-tee-back-thumb.webp', alt: 'Back of the red and blue Lightning tee', label: 'Back' }
    ]
  },
  {
    id: 0, slug: 'tank', name: 'Tank', palette: 'blue',
    art: '/assets/tank-sketch-v3.svg', priceLkr: 3500,
    photos: [
      { src: '/products/lightning-tank-front.webp', thumbnail: '/products/lightning-tank-front-thumb.webp', alt: 'Front of the red and blue Lightning tank', label: 'Front' },
      { src: '/products/lightning-tank-back.webp', thumbnail: '/products/lightning-tank-back-thumb.webp', alt: 'Back of the red and blue Lightning tank', label: 'Back' }
    ]
  }
];
