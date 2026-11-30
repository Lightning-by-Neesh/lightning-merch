'use strict';

const products = new Map(boltCollection.map(product => [product.id, product]));
const board = document.querySelector('#board');
const dialog = document.querySelector('dialog');
const panel = document.querySelector('#panel');
const backButton = document.querySelector('#back');
const storageKey = 'lightning-merch-cart-v1';
const motionsOff = matchMedia('(prefers-reduced-motion: reduce)');
const commerce = window.lightningCommerce;
const storeHome = location.pathname + location.search;
const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: commerce?.currency || 'LKR' });
const priceFor = (product, size) => product.variants ? product.variants[size]?.price : product.price;
const sizeAvailable = (product, size) => !product.variants || Boolean(product.variants[size]?.available);
const chosenSizes = new Map();
const cartButtons = document.querySelectorAll('.cart-button');
const Audio = window.AudioContext || window.webkitAudioContext;
let audio;
let shutter;

function playStickerShutter(event) {
  if (!event.isTrusted || !Audio) return;
  try {
    audio ||= new Audio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (!shutter) {
      const sampleRate = audio.sampleRate;
      shutter = audio.createBuffer(1, Math.ceil(sampleRate * .19), sampleRate);
      const samples = shutter.getChannelData(0);
      let lowNoise = 0;
      for (let i = 0; i < samples.length; i++) {
        const time = i / sampleRate;
        const white = Math.random() * 2 - 1;
        lowNoise += (white - lowNoise) * .12;
        const travel = Math.max(0, 1 - Math.abs(time - .028) / .027);
        const lock = Math.max(0, time - .049);
        const strike = time < .049 ? 0 : Math.min(lock / .003, 1) * Math.exp(-lock * 46);
        const ring = Math.sin(2 * Math.PI * 447 * lock) * .23 + Math.sin(2 * Math.PI * 735 * lock) * .12;
        const thump = Math.sin(2 * Math.PI * (115 * lock - 154 * lock ** 2)) * .24;
        samples[i] = travel * lowNoise * .105 + strike * (lowNoise * .24 + ring + thump) * .46;
      }
    }
    const source = audio.createBufferSource();
    source.buffer = shutter;
    source.connect(audio.destination);
    source.start();
  } catch { /* Keep the product usable if audio is unavailable. */ }
}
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
  for (const openCart of cartButtons) {
    const badge = openCart.querySelector('b');
    badge.textContent = String(count);
    badge.hidden = count === 0;
    openCart.setAttribute('aria-label', 'Cart, ' + count + (count === 1 ? ' item' : ' items'));
  }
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
  cancelFlight?.();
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
      caption.textContent = 'products are not pixelated in real life, obviously';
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

let cancelFlight;

function stickerPose(node, source = node) {
  if (!node || !source?.naturalWidth) return null;
  const bounds = node.getBoundingClientRect();
  if (!bounds.width || bounds.bottom < 0 || bounds.top > innerHeight) return null;
  const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
  const scale = Math.hypot(matrix.a, matrix.b) *
    Math.min(node.offsetWidth / source.naturalWidth, node.offsetHeight / source.naturalHeight);
  return {
    src: source.currentSrc || source.src, width: source.naturalWidth, height: source.naturalHeight,
    x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2,
    angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI, scale
  };
}

function flySticker(from, to, destination, opening) {
  if (!from || !to || motionsOff.matches) return;
  cancelFlight?.();
  const overlay = element('div', 'sticker-flight');
  overlay.setAttribute('aria-hidden', 'true');
  const art = image(from.src, '', 'flying-art');
  art.style.width = from.width + 'px';
  art.style.height = from.height + 'px';
  overlay.append(art);
  (opening ? dialog : document.body).append(overlay);

  const frame = (pose, offset, multiplier = 1) => ({
    offset,
    transform: 'translate(' + (pose.x - from.width / 2) + 'px,' +
      (pose.y - from.height / 2) + 'px) rotate(' + pose.angle + 'deg) scale(' + pose.scale * multiplier + ')'
  });
  const duration = opening ? 570 : 430;
  const animation = art.animate([
    frame(from, 0),
    frame({ ...to, y: to.y - (opening ? 12 : 4), angle: to.angle + (opening ? 9 : -4) }, .76, opening ? 1.06 : .96),
    frame(to, 1)
  ], { duration, easing: opening ? 'cubic-bezier(.2,.77,.22,1)' : 'cubic-bezier(.32,.04,.2,1)' });
  const hide = destination.animate([{ opacity: 0 }, { opacity: 0 }], { duration });
  let fade;
  if (!opening) {
    const backdrop = element('div', 'sticker-flight-veil');
    overlay.prepend(backdrop);
    fade = backdrop.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 290, fill: 'forwards' });
  }
  const cleanup = () => {
    overlay.remove();
    hide.cancel();
    fade?.cancel();
    cancelFlight = undefined;
  };
  cancelFlight = () => { animation.onfinish = null; animation.cancel(); cleanup(); };
  animation.onfinish = cleanup;
}

function stickerOnBoard(product) {
  return product && board.querySelector('[data-product-id="' + product.id + '"] .art');
}

function showProduct(product, from, source) {
  productOnScreen = product;
  panel.className = 'detail';
  panel.replaceChildren();
  const stage = element('div', 'stage');
  addGallery(stage, product);
  const nav = element('nav', 'piece-nav');
  nav.setAttribute('aria-label', 'Browse the collection');
  const previous = button('←', 'Previous item', () => browseProduct(product, -1));
  const next = button('→', 'Next item', () => browseProduct(product, 1));
  previous.dataset.step = '-1';
  next.dataset.step = '1';
  nav.append(previous, next);
  stage.append(nav);

  const info = element('div', 'info');
  const title = element('h1', '', product.name);
  title.id = 'title';
  info.append(title, element('p', 'drop-label', 'Pre-order'));
  if (product.description) info.append(element('p', '', product.description));
  const price = element('p', 'price');
  info.append(price);
  const order = element('div', 'order');
  order.append(element('div', 'size-label', 'Select size'));
  const sizes = element('div', 'sizes');
  sizes.setAttribute('role', 'group');
  sizes.setAttribute('aria-label', 'Size');
  const lastSize = chosenSizes.get(product.id);
  let size = sizeAvailable(product, lastSize) && product.sizes.includes(lastSize)
    ? lastSize : product.sizes.find(option => sizeAvailable(product, option));
  function updateOrder() {
    const amount = priceFor(product, size);
    price.textContent = Number.isFinite(amount) ? currency.format(amount) : 'Price unavailable.';
    add.disabled = !size;
    add.textContent = size ? 'Add to cart' : 'Unavailable';
  }
  for (const option of product.sizes) {
    const pick = button(option, '', () => {
      size = option;
      chosenSizes.set(product.id, option);
      for (const control of sizes.children) control.setAttribute('aria-pressed', String(control === pick));
      updateOrder();
    });
    pick.setAttribute('aria-pressed', String(option === size));
    pick.disabled = !sizeAvailable(product, option);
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
  order.append(add, added);
  updateOrder();
  panel.append(info, stage, order);
  const hero = stage.querySelector('.hero.illustration');
  const to = stickerPose(hero, source);
  if (!motionsOff.matches && from && to) {
    flySticker(from, to, hero, true);
    for (const [index, content] of [info, order].entries()) {
      content.animate(
        [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 300, delay: 95 + index * 65, easing: 'ease-out', fill: 'backwards' }
      );
    }
  }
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
    shop.href = storeHome;
    empty.append(element('h2', '', 'Nothing in the cart yet.'), element('p', '', 'Choose a piece and size to add it to your cart.'), shop);
    panel.append(empty);
    return;
  }

  const items = element('ul', 'cart-items');
  items.setAttribute('aria-label', 'Saved pieces');
  panel.append(items);
  for (const [index, row] of cart.entries()) {
    const product = products.get(row.id);
    const line = element('li', 'line');
    const summary = element('div', 'line-summary');
    const name = product.name + ', ' + row.size;
    summary.append(element('div', 'line-name', product.name), element('small', '', 'Size / ' + row.size));
    const amount = priceFor(product, row.size);
    if (Number.isFinite(amount)) summary.append(element('small', '', currency.format(amount * row.qty)));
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
    const increase = button('+', 'Increase quantity for ' + name, () => edit(1, 1));
    increase.disabled = !sizeAvailable(product, row.size);
    actions.append(button('−', 'Decrease quantity for ' + name, () => edit(-1, 0)), quantity,
      increase, button('×', 'Remove ' + name, () => edit(null, 2)));
    if (!sizeAvailable(product, row.size)) summary.append(element('small', '', 'Size unavailable'));
    line.append(image(product.art, '', ''), summary, actions);
    items.append(line);
  }
  const summary = element('aside', 'cart-summary');
  summary.append(element('h2', '', 'Order summary'));
  const hasPrices = cart.every(row => Number.isFinite(priceFor(products.get(row.id), row.size)));
  const subtotal = hasPrices ? cart.reduce((sum, row) => sum + priceFor(products.get(row.id), row.size) * row.qty, 0) : null;
  const total = element('p', 'cart-total');
  total.append(element('span', '', 'Subtotal'), element('strong', '', hasPrices ? currency.format(subtotal) : 'TBC'));
  summary.append(total);
  if (commerce?.checkout && cart.every(row => sizeAvailable(products.get(row.id), row.size))) {
    const feedback = element('p', 'checkout-status');
    feedback.setAttribute('role', 'status');
    const checkout = button('Continue to checkout', '', async () => {
      checkout.disabled = true;
      feedback.textContent = 'Checking your selection…';
      try {
        const items = cart.map(row => ({ id: products.get(row.id).variants[row.size].id, qty: row.qty }));
        const body = new URLSearchParams({ action: 'lightning_checkout', nonce: commerce.nonce, items: JSON.stringify(items) });
        const response = await fetch(commerce.checkout, { method: 'POST', body, credentials: 'same-origin' });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.data || 'Checkout is unavailable.');
        window.location.assign(result.data.checkout);
      } catch (error) {
        feedback.textContent = error.message || 'Checkout is unavailable.';
        checkout.disabled = false;
      }
    });
    checkout.className = 'buy';
    summary.append(feedback, checkout);
  } else {
    summary.append(element('p', 'checkout-status', commerce?.checkout
      ? 'Remove unavailable sizes to continue.' : 'Online checkout is unavailable.'));
  }
  const shop = element('a', 'continue-link', '← Keep browsing');
  shop.href = storeHome;
  summary.append(shop);
  panel.append(summary);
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
  cancelFlight?.();
  const key = location.hash.slice(1);
  const product = boltCollection.find(item => item.slug === key || item.legacyHash === key);
  if (product && key !== product.slug) history.replaceState(history.state, '', '#' + product.slug);
  if (!product && key === 'LBN-004') history.replaceState(history.state, '', location.pathname + location.search);
  if (!product && key !== 'cart') {
    if (dialog.open) {
      const sticker = stickerOnBoard(productOnScreen);
      const from = !motionsOff.matches && stickerPose(panel.querySelector('.hero.illustration'), sticker);
      dialog.close();
      (returnFocus?.isConnected ? returnFocus : board.querySelector('.item')).focus({ preventScroll: true });
      if (from) flySticker(from, stickerPose(sticker), sticker, false);
    }
    productOnScreen = null;
    return;
  }
  const sticker = !dialog.open && !motionsOff.matches ? stickerOnBoard(product) : null;
  const from = stickerPose(sticker);
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.cart-button').hidden = !product;
  dialog.classList.toggle('is-themed', Boolean(product));
  if (product) {
    setPalette(dialog, product);
    showProduct(product, from, sticker);
  } else {
    showCart();
  }
  dialog.scrollTop = 0;
  backButton.focus({ preventScroll: true });
}

for (const product of boltCollection) {
  const tile = button('', product.name, () => openPage(product.slug));
  tile.className = 'item';
  tile.addEventListener('click', playStickerShutter, { capture: true });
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
