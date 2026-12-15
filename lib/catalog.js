export const sizes = ['XS', 'S', 'M', 'L', 'XL'];

export const products = [
  {
    id: 5, slug: 'tee', name: 'Tee', palette: 'red',
    art: '/assets/tee-sketch-v3.svg', priceLkr: 3500,
    photos: [
      { src: '/products/tee-front-transparent-v2.webp', fallback: '/products/tee-front-original.png', thumbnail: '/products/lightning-tee-front-thumb.webp', alt: 'Front of the red and blue Lightning tee', label: 'Front' },
      { src: '/products/tee-back-transparent-v2.webp', fallback: '/products/tee-back-original.png', thumbnail: '/products/lightning-tee-back-thumb.webp', alt: 'Back of the red and blue Lightning tee', label: 'Back' }
    ]
  },
  {
    id: 0, slug: 'tank', name: 'Tank', palette: 'blue',
    art: '/assets/tank-sketch-v3.svg', priceLkr: 3500,
    photos: [
      { src: '/products/tank-front-transparent-v2.webp', fallback: '/products/tank-front-original.png', thumbnail: '/products/lightning-tank-front-thumb.webp', alt: 'Front of the red and blue Lightning tank', label: 'Front' },
      { src: '/products/tank-back-transparent-v2.webp', fallback: '/products/tank-back-original.png', thumbnail: '/products/lightning-tank-back-thumb.webp', alt: 'Back of the red and blue Lightning tank', label: 'Back' }
    ]
  }
];
