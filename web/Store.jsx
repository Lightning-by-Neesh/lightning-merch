import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, currentPrice, money } from './shared.js';
import { finishFlight, flySticker, motionsOff, playStickerShutter, stickerPose } from './sticker.js';
import './store.css';

const storageKey = 'lightning-merch-cart-v1';
const links = [['delivery-returns', 'Delivery & returns'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['contact', 'Contact']];
const legacy = { 'LBN-006': 'tee', 'LBN-001': 'tank', 'LBN-004': '' };
const isHero = product => product.id === 5 || product.id === 0;
const variantFor = (product, size) => product?.variants.find(variant => variant.size === size);

function route() {
  const hash = location.hash.slice(1);
  return Object.hasOwn(legacy, hash) ? legacy[hash] : hash;
}

function readCart() {
  try {
    const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(rows)) return [];
    const unique = new Map();
    for (const row of rows) {
      if (!Number.isInteger(row?.id) || typeof row.size !== 'string' || !Number.isSafeInteger(row.qty) || row.qty < 1) continue;
      const key = row.id + ':' + row.size;
      unique.set(key, { id: row.id, size: row.size, qty: Math.min(99, row.qty + (unique.get(key)?.qty || 0)) });
    }
    return [...unique.values()];
  } catch {
    return [];
  }
}

function Footer({ inside = false }) {
  return <footer id={inside ? undefined : 'store-footer'} className={'shop-foot' + (inside ? ' dialog-foot' : '')}>
    <nav aria-label="Shop information">
      {links.map(([slug, label]) => <a key={slug} href={'/info/' + slug + '.html'}>{label}</a>)}
    </nav>
  </footer>;
}

function CartButton({ count, onClick }) {
  return <button type="button" className="cart-button" aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`} onClick={onClick}>
    <span className="cart-sticker" aria-hidden="true" /><b aria-hidden="true" hidden={!count}>{count}</b>
  </button>;
}

function Price({ variant }) {
  if (currentPrice(variant) === null) return 'Price unavailable.';
  return variant.salePrice === null ? money(variant.price) :
    <><del>{money(variant.price)}</del>{' '}<strong>{money(variant.salePrice)}</strong></>;
}

function Product({ product, browse, add }) {
  const [selected, select] = useState('');
  const [photoIndex, showPhoto] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState([]);
  const [added, setAdded] = useState(false);
  const feedback = useRef();
  useEffect(() => () => clearTimeout(feedback.current), []);
  const variant = product.variants.find(entry => entry.size === selected && entry.stock !== 0) ||
    product.variants.find(entry => entry.stock !== 0);
  const photo = product.photos[photoIndex];
  const photoVisible = photo && !failedPhotos.includes(photoIndex);

  return <>
    <div className="info">
      <h1 id="title">{product.name}</h1>
      {product.description && <p>{product.description}</p>}
      <p className="price"><Price variant={variant} /></p>
    </div>
    <div className="stage">
      <figure className="media-frame">
        <div className="media-well">
          <img className={'hero' + (photoVisible ? '' : ' illustration')} src={photoVisible ? photo.src : product.art}
            alt={photoVisible ? photo.alt : 'Pixel illustration of the Lightning ' + product.name.toLowerCase()}
            onError={photoVisible ? () => setFailedPhotos(previous => [...previous, photoIndex]) : undefined} draggable="false" />
        </div>
        <figcaption>{photoVisible ? photo.alt : 'products are not pixelated in real life, obviously'}</figcaption>
      </figure>
      {product.photos.length > 1 && <div className="gallery-tabs" role="group" aria-label="Product photos">
        {product.photos.map((entry, index) => !failedPhotos.includes(index) && <button type="button" key={index}
          onClick={() => showPhoto(index)} aria-pressed={photoIndex === index} aria-label={'Show ' + entry.alt}><img src={entry.src} alt="" /></button>)}
      </div>}
      {browse && <nav className="piece-nav" aria-label="Browse the collection">
        <button type="button" onClick={() => browse(-1)} aria-label="Previous item">←</button>
        <button type="button" onClick={() => browse(1)} aria-label="Next item">→</button>
      </nav>}
    </div>
    <div className="order">
      <div className="size-label">Select size</div>
      <div className="sizes" role="group" aria-label="Size">
        {product.variants.map(entry => <button type="button" key={entry.size} disabled={entry.stock === 0}
          aria-pressed={entry.size === variant?.size} onClick={() => select(entry.size)}>{entry.size}</button>)}
      </div>
      <button type="button" className="buy" disabled={!variant} onClick={() => {
        if (!add(product.id, variant.size, 1)) return;
        setAdded(true);
        clearTimeout(feedback.current);
        feedback.current = setTimeout(() => setAdded(false), 850);
      }}>{!variant ? 'Unavailable' : added ? 'Saved ✓' : 'Add to cart'}</button>
      <span className="sr-only" role="status">{added && product.name + ', ' + variant?.size + ' saved to your cart.'}</span>
    </div>
  </>;
}

function Cart({ rows, products, edit, close }) {
  const lines = rows.map(row => {
    const product = products.find(entry => entry.id === row.id);
    const variant = variantFor(product, row.size);
    return { ...row, product, variant, price: currentPrice(variant) };
  });
  const count = rows.reduce((sum, row) => sum + row.qty, 0);
  const total = lines.every(line => line.price !== null) ? lines.reduce((sum, line) => sum + line.price * line.qty, 0) : null;
  return <>
    <div className="cart-heading"><h1 id="title">Your cart</h1><span className="cart-count">{count} {count === 1 ? 'piece' : 'pieces'}</span></div>
    {!count ? <div className="cart-empty">
      <h2>Nothing in the cart yet.</h2><p>Choose a piece and size to add it to your cart.</p>
      <button type="button" className="primary-link" onClick={close}>Explore the collection</button>
    </div> : <>
      <ul className="cart-items" aria-label="Saved pieces">
        {lines.map(({ id, size, qty, product, variant, price }) => {
          const name = product?.name || 'Archived item';
          const label = name + ', ' + size;
          return <li className="line" key={id + ':' + size}>
            {product ? <img src={product.art} alt="" /> : <span />}
            <div className="line-summary">
              <div className="line-name">{name}</div><small>Size / {size}</small>
              {price !== null && <small>{money(price * qty)}</small>}
              {(!variant || (variant.stock !== null && qty > variant.stock)) && <small>Selected quantity unavailable</small>}
            </div>
            <div className="actions">
              <button type="button" aria-label={'Decrease quantity for ' + label} onClick={() => edit(id, size, -1)}>−</button>
              <span aria-label={'Quantity ' + qty}>{qty}</span>
              <button type="button" aria-label={'Increase quantity for ' + label} disabled={!variant || qty >= (variant.stock ?? 99)}
                onClick={() => edit(id, size, 1)}>+</button>
              <button type="button" aria-label={'Remove ' + label} onClick={() => edit(id, size, null)}>×</button>
            </div>
          </li>;
        })}
      </ul>
      <aside className="cart-summary">
        <h2>Order summary</h2>
        <p className="cart-total"><span>Subtotal</span><strong>{total !== null ? money(total) : 'TBC'}</strong></p>
        <p className="checkout-status">Online checkout is unavailable. <a href="/info/contact.html">Contact Lightning to order.</a></p>
        <button type="button" className="continue-link" onClick={close}>← Keep browsing</button>
      </aside>
    </>}
  </>;
}

export default function Store() {
  const [products, setProducts] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState('Loading collection…');
  const [cart, setCart] = useState(readCart);
  const [key, setKey] = useState(route);
  const [theme, setTheme] = useState(null);
  const [cartNotice, setCartNotice] = useState('');
  const dialog = useRef();
  const back = useRef();
  const tiles = useRef(new Map());
  const opening = useRef(null);
  const navigation = useRef(null);
  const returnFocus = useRef();
  const hoverTimer = useRef();
  const noticeTimer = useRef();
  const object = products.find(product => product.slug === key);
  const visible = Boolean(object || key === 'cart');
  const count = cart.reduce((total, row) => total + row.qty, 0);

  useEffect(() => {
    const controller = new AbortController();
    const update = () => api('/catalog', { signal: controller.signal }).then(list => {
      setProducts(list);
      setCatalogStatus(list.length ? '' : 'No pieces available.');
    }).catch(error => {
      if (error.name !== 'AbortError') setCatalogStatus('The collection could not load. Please refresh.');
    });
    const hashChange = () => {
      const hash = location.hash.slice(1);
      if (Object.hasOwn(legacy, hash)) history.replaceState(history.state, '', location.pathname + location.search + (route() ? '#' + route() : ''));
      setKey(route());
    };
    const storage = event => {
      if (event.key === storageKey || event.key === null) setCart(readCart());
    };
    update();
    hashChange();
    window.addEventListener('focus', update);
    window.addEventListener('hashchange', hashChange);
    window.addEventListener('storage', storage);
    return () => {
      controller.abort();
      clearTimeout(hoverTimer.current);
      clearTimeout(noticeTimer.current);
      finishFlight();
      window.removeEventListener('focus', update);
      window.removeEventListener('hashchange', hashChange);
      window.removeEventListener('storage', storage);
    };
  }, []);

  useLayoutEffect(() => {
    const surface = dialog.current;
    finishFlight();
    if (visible) {
      if (!surface.open) surface.showModal();
      surface.scrollTop = 0;
      if (navigation.current) {
        surface.querySelector(`.piece-nav button:${navigation.current < 0 ? 'first' : 'last'}-child`)?.focus({ preventScroll: true });
        navigation.current = null;
      } else {
        back.current.focus({ preventScroll: true });
      }
      const target = surface.querySelector('.hero.illustration');
      if (opening.current && target) {
        flySticker(opening.current.pose, stickerPose(target, opening.current.source), target, surface, true);
      }
      opening.current = null;
    } else if (surface.open) {
      surface.close();
      (returnFocus.current?.isConnected ? returnFocus.current : document.querySelector('.item, .cart-button'))?.focus({ preventScroll: true });
      if (opening.current) {
        const { pose, source } = opening.current;
        flySticker(pose, stickerPose(source), source, surface, false);
      }
      opening.current = null;
    }
  }, [key, visible]);

  function open(next, event, product) {
    if (next === key) return;
    if (!dialog.current.open) returnFocus.current = document.activeElement;
    if (product && event) {
      playStickerShutter(event.nativeEvent);
      const source = event.currentTarget.querySelector('.art');
      if (!motionsOff.matches) opening.current = { pose: stickerPose(source), source };
    }
    history.pushState({ lightning: true }, '', '#' + next);
    setKey(next);
  }

  function close() {
    const source = tiles.current.get(object?.id)?.querySelector('.art');
    if (source && !motionsOff.matches) opening.current = {
      source, pose: stickerPose(dialog.current.querySelector('.hero.illustration'), source)
    };
    if (history.state?.lightning) history.back();
    else {
      history.replaceState(null, '', location.pathname + location.search);
      setKey('');
    }
  }

  function browse(step) {
    if (products.length < 2) return;
    const index = products.indexOf(object);
    const next = products[(index + step + products.length) % products.length].slug;
    history.replaceState(history.state, '', '#' + next);
    navigation.current = step;
    setKey(next);
  }

  function changeQuantity(id, size, change) {
    const existing = cart.find(row => row.id === id && row.size === size);
    const qty = change === null ? 0 : (existing?.qty || 0) + change;
    const variant = variantFor(products.find(entry => entry.id === id), size);
    if (change > 0 && (!variant || qty > (variant.stock ?? 99))) {
      setCartNotice('No more pieces available in this size.');
      clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setCartNotice(''), 2400);
      return false;
    }
    const rows = cart.filter(row => row !== existing);
    if (qty > 0) rows.splice(existing ? cart.indexOf(existing) : rows.length, 0, { id, size, qty });
    setCart(rows);
    try { localStorage.setItem(storageKey, JSON.stringify(rows)); } catch { /* Cart still works in memory. */ }
    return true;
  }

  function wash(id) {
    clearTimeout(hoverTimer.current);
    if (id === null && !motionsOff.matches) hoverTimer.current = setTimeout(() => setTheme(null), 110);
    else setTheme(id);
  }

  function tile(product) {
    return <button type="button" className={isHero(product) ? 'item' : 'collection-item'} key={product.id}
      data-product-id={product.id} aria-label={product.name}
      ref={node => { if (node) tiles.current.set(product.id, node); else tiles.current.delete(product.id); }}
      onClick={event => open(product.slug, event, product)}
      onPointerEnter={event => { if (event.pointerType !== 'touch') wash(product.id); }}
      onPointerLeave={event => { event.currentTarget.style.removeProperty('--dx'); wash(null); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) wash(product.id); }}
      onBlur={() => wash(null)}
      onPointerMove={event => {
        if (event.pointerType !== 'mouse' || motionsOff.matches) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty('--dx', ((event.clientX - bounds.left) / bounds.width - .5) * 8 + 'px');
      }}>
      <img src={product.art} alt="" className="art" draggable="false" />
      {!isHero(product) && <span>{product.name}</span>}
    </button>;
  }

  const extras = products.filter(product => !isHero(product));
  return <>
    {products.map(product => <div key={product.id} aria-hidden="true" data-palette={product.palette}
      className={'product-wash' + (theme === product.id ? ' is-active' : '')} />)}
    <a className="skip" href="#board">Skip to collection</a>
    <main id="board" tabIndex="-1" aria-labelledby="welcome">
      <div className="board-controls"><CartButton count={count} onClick={() => open('cart')} /></div>
      <div className="board-title"><h1 id="welcome"><span>you have entered </span><strong>bolt space</strong></h1></div>
      {products.filter(isHero).map(tile)}
      {catalogStatus && <p className="board-status" role="status">{catalogStatus}</p>}
    </main>
    {extras.length > 0 && <section className="collection-more" aria-label="More collection pieces">{extras.map(tile)}</section>}
    <Footer />
    <dialog ref={dialog} className={object ? 'is-themed' : undefined} aria-labelledby="title" onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => {
        if (!object || products.length < 2 || event.altKey || event.ctrlKey || event.metaKey ||
            event.target.closest('.gallery-tabs') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        browse(event.key === 'ArrowLeft' ? -1 : 1);
      }}>
      <div className="dialog-bar">
        <button id="back" ref={back} type="button" onClick={close}>← Back</button>
        {object && <div className="dialog-actions"><CartButton count={count} onClick={() => open('cart')} /></div>}
      </div>
      <section id="panel" className={object ? 'detail' : 'cart'}>
        {object && <Product key={object.id} product={object} browse={products.length > 1 && browse} add={changeQuantity} />}
        {key === 'cart' && <Cart rows={cart} products={products} edit={changeQuantity} close={close} />}
      </section>
      <p role="status" className={cartNotice ? 'cart-notice' : 'sr-only'}>{cartNotice}</p>
      <Footer inside />
    </dialog>
  </>;
}
