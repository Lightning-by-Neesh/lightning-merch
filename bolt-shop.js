'use strict';

const products = new Map(boltCollection.map(product => [product.id, product]));
const board = document.querySelector('#board');
const dialog = document.querySelector('dialog');
const panel = document.querySelector('#panel');
const backButton = document.querySelector('#back');
const storageKey = 'lightning-merch-cart-v1';
const motionsOff = matchMedia('(prefers-reduced-motion: reduce)');
const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' });
const chosenSizes = new Map();
const cartButtons = document.querySelectorAll('.cart-button');
const Audio = window.AudioContext || window.webkitAudioContext;
let audio;
let lastSound = -Infinity;
let lastCue;

// Short percussion cues model a fabric flick, switch, snap, latch and release.
const cues = {
  browse: [[0, .10, 180, .53], [.06, .048, 275, .20]],
  select: [[0, .036, 315, .81]],
  add: [[0, .052, 245, .58], [.049, .10, 410, .20]],
  cart: [[0, .115, 112, .34], [.07, .042, 270, .73]],
  remove: [[0, .090, 151, .70]]
};
const cueBuffers = new Map();

function makeCue(name) {
  const sampleRate = audio.sampleRate;
  const taps = cues[name];
  const duration = Math.max(...taps.map(([offset, length]) => offset + length));
  const buffer = audio.createBuffer(1, Math.ceil(duration * sampleRate), sampleRate);
  const samples = buffer.getChannelData(0);
  for (const [delay, length, frequency, texture] of taps) {
    const start = Math.round(delay * sampleRate);
    let filteredNoise = 0;
    for (let i = 0; i < Math.floor(length * sampleRate); i++) {
      const time = i / sampleRate;
      const progress = time / length;
      const phase = 2 * Math.PI * frequency * time * (1 - .29 * progress);
      filteredNoise = filteredNoise * .76 + (Math.random() * 2 - 1) * .24;
      const body = Math.sin(phase) * .72 + Math.sin(phase * 2.36) * .28;
      const envelope = Math.min(time / .004, 1) * (1 - progress) ** 3;
      samples[start + i] += envelope * ((1 - texture) * body + texture * filteredNoise) * .12;
    }
  }
  return buffer;
}

function playClick(control) {
  const name = control.dataset.sound || 'select';
  if (!Audio || (name === lastCue && performance.now() - lastSound < 55)) return;
  try {
    audio ||= new Audio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (!cueBuffers.has(name)) cueBuffers.set(name, makeCue(name));
    const source = audio.createBufferSource();
    source.buffer = cueBuffers.get(name);
    source.connect(audio.destination);
    source.start();
    lastCue = name;
    lastSound = performance.now();
  } catch { /* Leave controls usable if audio is unavailable. */ }
}

document.addEventListener('click', event => {
  const control = event.target.closest('button:not(:disabled)');
  if (event.isTrusted && control) playClick(control);
}, { capture: true });
let cart = [];
let returnFocus = null;
let productOnScreen = null;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, label, action) {
  const node = element('button', '', text);
  node.type = 'button';
  if (label) node.setAttribute('aria-label', label);
  node.addEventListener('click', action);
  return node;
}

function image(src, alt, className) {
  const node = element('img', className);
  node.alt = alt;
  node.draggable = false;
  node.src = src;
  return node;
}

function recoverCart(raw) {
  if (!raw) return [];
  let rows;
  try { rows = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(rows)) return [];
  const result = [];
  for (const row of rows) {
    if (!row || !products.get(row.id)?.sizes.includes(row.size) ||
        !Number.isSafeInteger(row.qty) || row.qty <= 0) continue;
    const existing = result.find(item => item.id === row.id && item.size === row.size);
    if (existing) existing.qty = Math.min(Number.MAX_SAFE_INTEGER, existing.qty + row.qty);
    else result.push({ id: row.id, size: row.size, qty: row.qty });
  }
  return result;
}

function readCart() {
  try { return recoverCart(localStorage.getItem(storageKey)); }
  catch { return cart; }
}

function showCount() {
  const count = cart.reduce((total, item) => total + item.qty, 0);
  for (const openCart of cartButtons) openCart.querySelector('b').textContent = String(count);
}

let storageAvailable = true;
function changeQuantity(id, size, delta) {
  if (storageAvailable) cart = readCart();
  const existing = cart.find(item => item.id === id && item.size === size);
  if (existing) {
    existing.qty = delta === null ? 0 : Math.min(Number.MAX_SAFE_INTEGER, existing.qty + delta);
    if (existing.qty <= 0) cart = cart.filter(item => item !== existing);
  } else if (delta > 0) {
    cart.push({ id, size, qty: delta });
  }
  try {
    if (cart.length) localStorage.setItem(storageKey, JSON.stringify(cart));
    else localStorage.removeItem(storageKey);
  } catch { storageAvailable = false; }
  showCount();
}

function openPage(key) {
  if (location.hash === '#' + key) return;
  if (!dialog.open) returnFocus = document.activeElement;
  history.pushState({ bolt: true }, '', '#' + key);
  render();
}

function goBack() {
  if (history.state?.bolt) {
    history.back();
  } else {
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(null, '', url);
    render();
  }
}

function browseProduct(product, step) {
  const index = (boltCollection.indexOf(product) + step + boltCollection.length) % boltCollection.length;
  const next = boltCollection[index];
  history.replaceState(history.state, '', '#' + next.slug);
  setPalette(dialog, next);
  showProduct(next);
  panel.querySelector('[data-step="' + step + '"]').focus({ preventScroll: true });
}

function addGallery(stage, product) {
  const frame = element('figure', 'media-frame');
  const well = element('div', 'media-well');
  const hero = element('img', 'hero');
  hero.draggable = false;
  const caption = element('figcaption');
  const tabs = element('div', 'gallery-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Product photos');
  well.append(hero);
  frame.append(well, caption);
  stage.append(frame, tabs);
  const photos = (product.photos || []).filter(photo => photo.src && photo.alt);

  function select(index, keepFocus = false) {
    tabs.replaceChildren();
    tabs.hidden = photos.length < 2;
    if (!photos.length) {
      hero.onerror = null;
      hero.classList.add('illustration');
      hero.alt = 'Pixel illustration of the Lightning ' + product.name.toLowerCase();
      hero.src = product.art;
      caption.textContent = 'Low-res on purpose. High standards elsewhere.';
      return;
    }
    const photo = photos[index];
    hero.classList.remove('illustration');
    hero.alt = photo.alt;
    hero.onerror = () => {
      photos.splice(index, 1);
      select(Math.max(0, Math.min(index, photos.length - 1)), keepFocus);
    };
    hero.src = photo.src;
    caption.textContent = photo.alt;
    if (photos.length < 2) return;
    photos.forEach((entry, i) => {
      const tab = button('', 'Show photo ' + (i + 1) + ': ' + entry.alt, () => select(i, true));
      tab.setAttribute('aria-pressed', String(i === index));
      tab.append(image(entry.src, '', ''));
      tabs.append(tab);
    });
    if (keepFocus) tabs.children[index].focus({ preventScroll: true });
  }
  select(0);
}

function addSizeGuide(order, product) {
  const guide = product.sizeGuide;
  if (!guide?.columns?.length || !guide.rows?.length) return;
  const details = element('details', 'fit-guide');
  details.append(element('summary', '', 'Size guide'));
  const table = element('table');
  table.append(element('caption', '', guide.caption || 'Garment measurements'));
  const head = table.createTHead().insertRow();
  for (const label of guide.columns) {
    const cell = element('th', '', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const values of guide.rows) {
    const row = body.insertRow();
    values.forEach((value, i) => {
      const cell = element(i === 0 ? 'th' : 'td', '', value);
      if (i === 0) cell.scope = 'row';
      row.append(cell);
    });
  }
  details.append(table);
  order.append(details);
}

function animateSticker(product, from) {
  const hero = panel.querySelector('.hero.illustration');
  if (motionsOff.matches || !hero || !from?.width || from.bottom < 0 || from.top > innerHeight) return;
  const to = hero.getBoundingClientRect();
  if (!to.width || !to.height) return;
  const dx = from.x + from.width / 2 - to.x - to.width / 2;
  const dy = from.y + from.height / 2 - to.y - to.height / 2;
  const scale = Math.min(from.width / to.width, from.height / to.height);
  const art = board.querySelector('[data-product-id="' + product.id + '"]');
  const angle = getComputedStyle(art).getPropertyValue('--r');
  hero.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + angle + ') scale(' + scale + ')' },
    { transform: 'rotate(-6deg)' }], { duration: 310, easing: 'cubic-bezier(.2,.8,.18,1)' });
}

function showProduct(product, from) {
  productOnScreen = product;
  panel.className = 'detail';
  panel.replaceChildren();
  const stage = element('div', 'stage');
  addGallery(stage, product);
  const nav = element('nav', 'piece-nav');
  nav.setAttribute('aria-label', 'Browse the collection');
  const previous = button('←', 'Previous item', () => browseProduct(product, -1));
  const next = button('→', 'Next item', () => browseProduct(product, 1));
  previous.dataset.sound = next.dataset.sound = 'browse';
  previous.dataset.step = '-1';
  next.dataset.step = '1';
  nav.append(previous, element('span', '', (boltCollection.indexOf(product) + 1) + ' / ' + boltCollection.length), next);
  stage.append(nav);

  const info = element('div', 'info');
  const title = element('h1', '', product.name);
  title.id = 'title';
  info.append(element('p', 'drop-label', 'Pre-order'), title);
  if (product.description) info.append(element('p', '', product.description));
  const hasPrice = Number.isFinite(product.price);
  info.append(element('p', hasPrice ? 'price' : 'price-pending', hasPrice ? currency.format(product.price) : 'Price unavailable.'));
  const order = element('div', 'order');
  order.append(element('div', 'size-label', 'Select size'));
  const sizes = element('div', 'sizes');
  sizes.setAttribute('role', 'group');
  sizes.setAttribute('aria-label', 'Size');
  let size = chosenSizes.get(product.id) || product.sizes[0];
  for (const option of product.sizes) {
    const pick = button(option, '', () => {
      size = option;
      chosenSizes.set(product.id, option);
      for (const control of sizes.children) control.setAttribute('aria-pressed', String(control === pick));
    });
    pick.setAttribute('aria-pressed', String(option === size));
    sizes.append(pick);
  }
  order.append(sizes);
  addSizeGuide(order, product);
  const addLabel = 'Add to cart';
  const added = element('span', 'sr-only');
  added.setAttribute('role', 'status');
  let feedbackTimer;
  const add = button(addLabel, '', () => {
    changeQuantity(product.id, size, 1);
    add.textContent = 'Saved ✓';
    added.textContent = product.name + ', ' + size + ' saved to your cart.';
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { add.textContent = addLabel; }, 850);
  });
  add.className = 'buy';
  add.dataset.sound = 'add';
  order.append(add, added);
  info.append(order);
  panel.append(stage, info);
  animateSticker(product, from);
}

function showCart() {
  productOnScreen = null;
  panel.className = 'cart';
  panel.replaceChildren();
  const heading = element('div', 'cart-heading');
  const title = element('h1', '', 'Your cart');
  title.id = 'title';
  const count = cart.reduce((total, row) => total + row.qty, 0);
  heading.append(title, element('span', 'cart-count', count + (count === 1 ? ' piece' : ' pieces')));
  panel.append(heading);
  if (!count) {
    const empty = element('div', 'cart-empty');
    const shop = element('a', 'primary-link', 'Explore the collection');
    shop.href = './';
    empty.append(element('h2', '', 'Nothing in the cart yet.'), element('p', '', 'Choose a piece and size to add it to your cart.'), shop);
    panel.append(empty);
    return;
  }

  const layout = element('div', 'cart-layout');
  const items = element('ul', 'cart-items');
  items.setAttribute('aria-label', 'Saved pieces');
  layout.append(items);
  panel.append(layout);
  for (const [index, row] of cart.entries()) {
    const product = products.get(row.id);
    const line = element('li', 'line');
    const summary = element('div', 'line-summary');
    const name = product.name + ', ' + row.size;
    summary.append(element('div', 'line-name', product.name), element('small', '', 'Size / ' + row.size));
    if (Number.isFinite(product.price)) summary.append(element('small', '', currency.format(product.price * row.qty)));
    const actions = element('div', 'actions');
    function edit(delta, controlIndex) {
      changeQuantity(row.id, row.size, delta);
      showCart();
      const nearest = panel.querySelectorAll('.line')[Math.min(index, cart.length - 1)];
      (nearest?.querySelectorAll('button')[controlIndex] || panel.querySelector('.primary-link') || backButton)
        .focus({ preventScroll: true });
    }
    const quantity = element('span', '', row.qty);
    quantity.setAttribute('aria-label', 'Quantity ' + row.qty);
    actions.append(button('−', 'Decrease quantity for ' + name, () => edit(-1, 0)), quantity,
      button('+', 'Increase quantity for ' + name, () => edit(1, 1)),
      button('×', 'Remove ' + name, () => edit(null, 2)));
    actions.querySelectorAll('button').forEach((control, index) => {
      control.dataset.sound = index === 1 ? 'add' : 'remove';
    });
    line.append(image(product.art, '', ''), summary, actions);
    items.append(line);
  }
  const summary = element('aside', 'cart-summary');
  summary.append(element('h2', '', 'Order summary'));
  const hasPrices = cart.every(row => Number.isFinite(products.get(row.id).price));
  const subtotal = hasPrices ? cart.reduce((sum, row) => sum + products.get(row.id).price * row.qty, 0) : null;
  const total = element('p', 'cart-total');
  total.append(element('span', '', 'Subtotal'), element('strong', '', hasPrices ? currency.format(subtotal) : 'TBC'));
  summary.append(total);
  summary.append(element('p', 'checkout-status', 'Online checkout is unavailable.'));
  const shop = element('a', 'continue-link', '← Keep browsing');
  shop.href = './';
  summary.append(shop);
  layout.append(summary);
}

function setPalette(surface, product) {
  const [glow, base, accent, origin] = product.palette;
  surface.style.setProperty('--theme-glow', glow);
  surface.style.setProperty('--theme-base', base);
  surface.style.setProperty('--theme-accent', accent);
  surface.style.setProperty('--theme-origin', origin);
}

let hoveredTile;
let themeTimer;
let activeWash;
const washes = new Map();

function updateWash() {
  clearTimeout(themeTimer);
  const focusedTile = document.activeElement?.closest('.item:focus-visible');
  const nextWash = washes.get(hoveredTile || focusedTile);
  const apply = () => {
    activeWash?.classList.remove('is-active');
    nextWash?.classList.add('is-active');
    activeWash = nextWash;
  };
  if (nextWash) apply();
  else themeTimer = setTimeout(apply, motionsOff.matches ? 0 : 110);
}

function render() {
  const key = location.hash.slice(1);
  const product = boltCollection.find(item => item.slug === key || item.legacyHash === key);
  if (product && key !== product.slug) history.replaceState(history.state, '', '#' + product.slug);
  if (!product && key === 'LBN-004') history.replaceState(history.state, '', location.pathname + location.search);
  if (!product && key !== 'cart') {
    productOnScreen = null;
    if (dialog.open) {
      dialog.close();
      (returnFocus?.isConnected ? returnFocus : board.querySelector('.item')).focus({ preventScroll: true });
    }
    return;
  }
  const sticker = product && !dialog.open ? board.querySelector('[data-product-id="' + product.id + '"] .art') : null;
  const from = sticker?.getBoundingClientRect();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.cart-button').hidden = !product;
  dialog.classList.toggle('is-themed', Boolean(product));
  if (product) {
    setPalette(dialog, product);
    showProduct(product, from);
  } else {
    showCart();
  }
  dialog.scrollTop = 0;
  backButton.focus({ preventScroll: true });
}

for (const product of boltCollection) {
  const tile = button('', product.name, () => openPage(product.slug));
  tile.className = 'item';
  tile.dataset.sound = 'browse';
  tile.dataset.productId = product.id;
  tile.append(image(product.art, '', 'art'));
  const wash = element('div', 'product-wash');
  wash.setAttribute('aria-hidden', 'true');
  setPalette(wash, product);
  document.body.prepend(wash);
  washes.set(tile, wash);
  tile.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hoveredTile = tile;
    updateWash();
  });
  tile.addEventListener('pointerleave', () => {
    if (hoveredTile === tile) hoveredTile = undefined;
    updateWash();
  });
  tile.addEventListener('focus', updateWash);
  tile.addEventListener('blur', () => queueMicrotask(updateWash));
  tile.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motionsOff.matches) return;
    const bounds = tile.getBoundingClientRect();
    tile.style.setProperty('--dx', ((event.clientX - bounds.left) / bounds.width - .5) * 8 + 'px');
  });
  tile.addEventListener('pointerleave', () => tile.style.removeProperty('--dx'));
  board.append(tile);
}

for (const child of document.querySelector('#store-footer').children) {
  dialog.querySelector('.dialog-foot').append(child.cloneNode(true));
}
backButton.addEventListener('click', goBack);
dialog.addEventListener('cancel', event => { event.preventDefault(); goBack(); });
dialog.addEventListener('keydown', event => {
  if (!productOnScreen || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('.gallery-tabs') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  browseProduct(productOnScreen, event.key === 'ArrowLeft' ? -1 : 1);
});
for (const openCart of cartButtons) openCart.addEventListener('click', () => openPage('cart'));
window.addEventListener('hashchange', render);
window.addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  cart = readCart();
  showCount();
  if (dialog.open && location.hash === '#cart') showCart();
});
cart = readCart();
showCount();
render();
