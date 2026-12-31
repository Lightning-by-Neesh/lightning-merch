import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { products, sizes } from '../lib/catalog.js';
import { Checkout, money, OrderConfirmed } from './Checkout.jsx';
import { cartKey, finishRequest, saveCart, saveReceipt, readReceipt, clearReceipt } from './checkout-session.js';
import useSoundtrack from './useSoundtrack.js';
import BoltSpace from './BoltSpace.jsx';
import './store.css';

const entryGateEnabled = true;

const whatsappNumber = import.meta.env.VITE_WHATSAPP_NUMBER?.replace(/\D/g, '') || '94766672557';

const emptyDraft = { customerName: '', phone: '', email: '', residentialAddress: '', consentGiven: false };
const links = [['delivery-returns', 'Pickup & returns'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['contact', 'Contact']];
const legacy = { 'LBN-006': 'kits', 'LBN-001': 'tank', 'LBN-004': 'kits', board: 'kits' };
const productsById = new Map(products.map(product => [product.id, product]));
const measurements = { XS: [18, 25], S: [19, 26], M: [20, 27], L: [21, 28], XL: [22, 29] };

function SizeGuide({ product, selected }) {
  return <details className="size-guide">
    <summary>size guide</summary>
    <table>
      <caption>{product.name.toLowerCase()} measurements in inches</caption>
      <thead><tr>
        <th scope="col">size</th><th scope="col">chest</th><th scope="col">length</th>
      </tr></thead>
      <tbody>{sizes.map(size => <tr key={size} className={size === selected ? 'selected-size' : undefined}>
        <th scope="row">{size.toLowerCase()}</th>
        {measurements[size].map((measurement, index) => <td key={index}>{measurement}</td>)}
      </tr>)}</tbody>
    </table>
    <p>lay a similar garment that fits you flat. measure across chest and measure length from the highest point of the shoulder to the bottom hem.</p>
  </details>;
}

function route() {
  const hash = location.hash.slice(1);
  return Object.hasOwn(legacy, hash) ? legacy[hash] : hash;
}

function readCart() {
  try {
    const rows = JSON.parse(localStorage.getItem(cartKey) || '[]');
    if (!Array.isArray(rows)) return [];
    const unique = new Map();
    for (const row of rows) {
      if (!row || !productsById.has(row.id) || !sizes.includes(row.size) || !Number.isSafeInteger(row.qty) || row.qty < 1) continue;
      const key = row.id + ':' + row.size;
      unique.set(key, { id: row.id, size: row.size, qty: Math.min(20, row.qty + (unique.get(key)?.qty || 0)) });
    }
    return [...unique.values()];
  } catch {
    return [];
  }
}

function Footer({ inside = false, soundControl }) {
  return <footer id={inside ? undefined : 'store-footer'} className={'shop-foot' + (inside ? ' dialog-foot' : '')}>
    <nav aria-label="shop information">
      {links.map(([slug, label]) => <a key={slug} href={'/info/' + slug + '.html'}>{label}</a>)}
    </nav>
    <small className="shop-copyright">© 2026 Lightning</small>
    {soundControl}
  </footer>;
}

function CartButton({ count, onClick, compact = false }) {
  const label = 'go to cart' + (count > 0 ? ` (${count})` : '');
  return <button type="button" className={'cart-button' + (compact ? ' cart-compact' : '')} aria-label={label} onClick={onClick}>
    <span className="cart-bag" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 8h14l1 13H4L5 8Zm4 2V6a3 3 0 0 1 6 0v4" />
      </svg>
      <span className="cart-badge">{count}</span>
    </span>
    {!compact && 'go to cart'}
  </button>;
}

function Product({ product, add, cart, checkout }) {
  const [selected, select] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [feedbackText, setFeedbackText] = useState('');
  const inCart = cart.find(row => row.id === product.id && row.size === selected)?.qty ?? 0;
  const remaining = 20 - inCart;
  const needsSize = feedbackText === 'select a size first.';
  const feedback = useRef();
  const zoomDialog = useRef();
  useEffect(() => () => clearTimeout(feedback.current), []);
  const { photo } = product;

  function addSelection() {
    clearTimeout(feedback.current);
    if (!selected) {
      setFeedbackText('select a size first.');
      return false;
    }
    if (quantity > remaining) {
      setFeedbackText('max 20 per size in cart');
      return false;
    }
    add(product.id, selected, quantity);
    setQuantity(1);
    setFeedbackText('saved');
    feedback.current = setTimeout(() => setFeedbackText(''), 1800);
    return true;
  }

  return <>
    <div className="info">
      <h1 id="title">{product.name.toLowerCase()}</h1>
      {product.description && <p>{product.description}</p>}
      <p className="price">{money(product.priceLkr)}</p>
    </div>
    <div className="stage">
      <figure className="media-frame">
        <div className="media-well">
          <button type="button" className="product-zoom-trigger" aria-label="zoom in on product photo"
            onClick={() => zoomDialog.current.showModal()}>
            <svg className="product-zoom-indicator" width="19" height="19" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <circle cx="10" cy="10" r="6" /><path d="m14.5 14.5 5 5m-12-9.5h5m-2.5-2.5v5" />
            </svg>
          </button>
          <img className="hero" src={photo.src} srcSet={photo.srcSet} sizes="(max-width: 680px) 100vw, 620px"
            alt={photo.alt} draggable="false" />
        </div>
      </figure>
      <dialog className="product-zoom" ref={zoomDialog} aria-label="enlarged product photo" onClick={event => {
        if (event.target === event.currentTarget || event.target.tagName === 'IMG') event.currentTarget.close();
      }} onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.close();
      }}>
        <button type="button" className="product-zoom-button" onClick={() => zoomDialog.current.close()}>close <span aria-hidden="true">×</span></button>
        <img src={photo.zoom} alt={photo.alt} />
      </dialog>
    </div>
    <div className="order">
      <div className="size-label">select size</div>
      <div className={needsSize ? "sizes size-required" : "sizes"} role="group" aria-label="size">
        {sizes.map(size => <button type="button" key={size}
          aria-pressed={size === selected} onClick={() => { select(size); setQuantity(1); setFeedbackText(''); }}>{size.toLowerCase()}</button>)}
      </div>
      <div className="product-actions">
        <div className="product-quantity" role="group" aria-label="quantity to add">
          <button type="button" aria-label="decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(value => Math.max(1, value - 1))}>−</button>
          <output aria-label="quantity">{quantity}</output>
          <button type="button" aria-label="increase quantity" disabled={quantity >= remaining} onClick={() => setQuantity(value => Math.min(remaining, value + 1))}>+</button>
        </div>
        <button type="button" className="buy" onClick={addSelection}>{feedbackText === 'saved' ? feedbackText : 'add to cart'}</button>
      </div>
      <button type="button" className="product-checkout" onClick={() => {
        if (cart.length > 0 || addSelection()) checkout();
      }}>checkout <span aria-hidden="true">→</span></button>
      <p className="product-feedback" role="status">{feedbackText === 'saved' ? '' : feedbackText}</p>
      <SizeGuide product={product} selected={selected} />
    </div>
  </>;
}

function Cart({ rows, edit, close, checkout }) {
  const count = rows.reduce((sum, row) => sum + row.qty, 0);
  const total = rows.reduce((sum, row) => sum + productsById.get(row.id).priceLkr * row.qty, 0);
  return <>
    <div className="cart-heading"><h1 id="title">your cart</h1><span className="cart-count">{count} {count === 1 ? 'piece' : 'pieces'}</span></div>
    {!count ? <div className="cart-empty">
      <h2>nothing in the cart yet.</h2><p>choose a piece and size to add it to your cart.</p>
      <button type="button" className="primary-link" onClick={close}>explore the collection</button>
    </div> : <>
      <ul className="cart-items" aria-label="saved pieces">
        {rows.map(({ id, size, qty }) => {
          const product = productsById.get(id);
          const label = product.name.toLowerCase() + ', ' + size.toLowerCase();
          return <li className="line" key={id + ':' + size}>
            <img src={product.photo.thumbnail} alt="" />
            <div className="line-summary">
              <div className="line-name">{product.name.toLowerCase()}</div><small>size / {size.toLowerCase()}</small>
              <small>{money(product.priceLkr * qty)}</small>
            </div>
            <div className="actions">
              <button type="button" aria-label={'decrease quantity for ' + label} onClick={() => edit(id, size, -1)}>-</button>
              <span aria-label={'quantity ' + qty}>{qty}</span>
              <button type="button" aria-label={'increase quantity for ' + label}
                disabled={qty >= 20} onClick={() => edit(id, size, 1)}>+</button>
              <button type="button" aria-label={'remove ' + label} onClick={() => edit(id, size, null)}>remove</button>
            </div>
          </li>;
        })}
      </ul>
      <aside className="cart-summary">
        <h2>order summary</h2>
        <p className="cart-total"><span>subtotal</span><strong>{money(total)}</strong></p>
        <p>pickup only at lightning spaces. we’ll message you with the location and time.</p>
        <button type="button" className="buy" onClick={checkout}>checkout</button>
        <button type="button" className="continue-link" onClick={close}>keep browsing</button>
      </aside>
    </>}
  </>;
}

export default function Store() {
  const [cart, setCart] = useState(readCart);
  const [key, setKey] = useState(route);
  const [entryStage, setEntryStage] = useState(() => {
    if (!entryGateEnabled || (route() === 'order-confirmed' && readReceipt())) return 'open';
    try { return sessionStorage.getItem('lightning-space-unlocked-v2') === '1' ? 'open' : 'entry'; }
    catch { return 'entry'; }
  });
  const unlocked = entryStage === 'open';
  const [draft, setDraft] = useState(emptyDraft);
  const [receipt, setReceipt] = useState(readReceipt);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const dialog = useRef();
  const back = useRef();
  const returnFocus = useRef();
  const previousView = useRef();
  const object = products.find(product => product.slug === key);
  const checkout = key === 'checkout';
  const confirmed = key === 'order-confirmed' && receipt;
  const visible = unlocked && Boolean(object || key === 'cart' || checkout || confirmed);
  const view = !unlocked ? entryStage : ['bolt-space', 'spaces', 'about', 'community'].includes(key) ? key :
    (visible || key === 'kits' || key === 'order-confirmed' ? 'kits' : 'bolt-space');
  const count = cart.reduce((total, row) => total + row.qty, 0);

  useEffect(() => {
    const hashChange = () => {
      const hash = location.hash.slice(1);
      if (Object.hasOwn(legacy, hash)) history.replaceState(history.state, '', location.pathname + location.search + (route() ? '#' + route() : ''));
      const next = route();
      setKey(next);
    };
    const storage = event => {
      if (event.key === cartKey || event.key === null) setCart(readCart());
    };
    function restorePayment(event) {
      if (event.persisted && route() === 'order-confirmed') location.reload();
    }
    window.addEventListener('pageshow', restorePayment);
    hashChange();
    window.addEventListener('hashchange', hashChange);
    window.addEventListener('popstate', hashChange);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('pageshow', restorePayment);
      window.removeEventListener('hashchange', hashChange);
      window.removeEventListener('popstate', hashChange);
      window.removeEventListener('storage', storage);
    };
  }, []);

  useLayoutEffect(() => {
    const surface = dialog.current;
    if (visible) {
      if (!surface.open) surface.showModal();
      surface.scrollTop = 0;
      (back.current || surface.querySelector("#title"))?.focus({ preventScroll: true });
    } else if (surface.open) {
      surface.close();
      if (view === 'kits') {
        const trigger = returnFocus.current;
        (trigger?.isConnected && !trigger.closest('[inert]') ? trigger : document.querySelector('#kits-title'))?.focus({ preventScroll: true });
      }
    }
  }, [key, view, visible]);

  useLayoutEffect(() => {
    if (previousView.current && previousView.current !== view && !visible) {
      const heading = document.querySelector('.bolt-layer[data-active="true"] h1');
      heading?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    previousView.current = view;
  }, [view, visible]);

  const soundtrack = useSoundtrack(view !== 'entry');
  const soundControl = <button type="button" className="sound-toggle" aria-label="Background music"
    aria-pressed={soundtrack.enabled} title={soundtrack.enabled ? 'Mute music' : 'Play music'} onClick={soundtrack.toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z" />
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        d={soundtrack.enabled ? 'M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12' : 'm16 10 5 5m0-5-5 5'} />
    </svg>
  </button>;

  const startSoundtrack = soundtrack.enter;

  function beginEntry() {
    setEntryStage('password');
  }

  useEffect(() => {
    if (entryStage !== 'arrival') return;
    const timer = setTimeout(() => {
      try { sessionStorage.setItem('lightning-space-unlocked-v2', '1'); } catch { /* Storage is optional. */ }
      const destination = route() || 'bolt-space';
      history.replaceState(null, '', location.pathname + location.search + '#' + destination);
      setKey(destination);
      setEntryStage('open');
      startSoundtrack();
    }, 2500);
    return () => clearTimeout(timer);
  }, [entryStage, startSoundtrack]);

  function navigate(event, target) {
    if (event.button > 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (target === 'entry') target = 'bolt-space';
    if (target === view) return;
    const next = target;
    history.pushState(null, '', location.pathname + location.search + (next ? '#' + next : ''));
    setKey(next);
  }

  function open(next) {
    if (next === key) return;
    if (next === 'checkout' && receipt) {
      clearReceipt();
      setReceipt(null);
    }
    if (!dialog.current.open) returnFocus.current = document.activeElement;
    history.pushState({ lightning: true, previous: key }, '', '#' + next);
    setKey(next);
  }

  function close() {
    if (busyRef.current) return;
    if (confirmed) {
      history.replaceState(null, '', location.pathname + '#kits');
      setKey('kits');
      return;
    }
    if (history.state?.lightning) history.back();
    else {
      history.replaceState(null, '', location.pathname + '#kits');
      setKey('kits');
    }
  }

  function changeQuantity(id, size, change) {
    const existing = cart.find(row => row.id === id && row.size === size);
    const qty = change === null ? 0 : Math.min(20, (existing?.qty || 0) + change);
    const rows = cart.filter(row => row !== existing);
    if (qty > 0) rows.splice(existing ? cart.indexOf(existing) : rows.length, 0, { id, size, qty });
    setCart(rows);
    saveCart(rows);
    return qty;
  }

  function backToCart() {
    if (history.state?.previous === 'cart') history.back();
    else {
      history.replaceState(history.state, '', '#cart');
      setKey('cart');
    }
  }

  function redirectToPayment(order, request, url) {
    saveReceipt({ ...order, requestId: request.id });
    try { if (url) sessionStorage.setItem('payment-' + request.id, url); } catch { /* Optional resume link. */ }
    // Keep checkout mounted until navigation. Back opens the matching status page.
    history.replaceState(null, '', location.pathname + '?receipt=' + order.orderCode + '#order-confirmed');
    finishRequest(request, readCart);
    if (url) location.assign(url);
    else location.reload();
  }

  const featured = products[0];
  const campaign = featured.photo;

  return <>
    <BoltSpace beginEntry={beginEntry} prepareSound={soundtrack.prepare} unlock={() => setEntryStage('arrival')} view={view} navigate={navigate} footer={<Footer />} soundControl={soundControl}
      cartControl={<CartButton count={count} onClick={() => open('cart')} compact />}>
      <div id="board" itemScope itemType="https://schema.org/OnlineStore">
        <meta itemProp="name" content="lightning kits" />
        <link itemProp="sameAs" href={`https://wa.me/${whatsappNumber}`} />
        <h1 id="kits-title" className="sr-only" tabIndex="-1">kits</h1>
        {receipt && <button className="receipt-return" type="button" onClick={() => open('order-confirmed')}>view order code</button>}
        {view === 'kits' && <button className="kit-campaign" type="button" aria-label="tank, tap to get" onClick={() => open(featured.slug)}>
          <img src={campaign.src} srcSet={campaign.srcSet} sizes="(orientation: portrait) 120svh, 65vw"
            alt={campaign.alt} fetchPriority="high" draggable="false" />
          <span className="kit-invite">
            <span>tank<small>tap to get</small></span>
            <svg aria-hidden="true" viewBox="0 0 100 30" preserveAspectRatio="none">
              <path d="M0 29 H72 L99 1" />
            </svg>
          </span>
        </button>}
      </div>
    </BoltSpace>
    <dialog ref={dialog} className={'shop-dialog' + (object ? ' is-themed' : '')} data-palette={object?.palette} data-product-id={object?.id} aria-labelledby="title" onCancel={event => { event.preventDefault(); close(); }}>
      <div className="dialog-bar">
        {!confirmed && <button id="back" ref={back} type="button" disabled={busy} onClick={close}>back</button>}
        {soundControl}
        {object && <CartButton count={count} onClick={() => open('cart')} compact />}
      </div>
      <section id="panel" key={key} className={object ? 'detail' : key === 'cart' ? 'cart' : undefined}>
        {object && <Product key={object.id} product={object} add={changeQuantity} cart={cart} checkout={() => open('checkout')} />}
        {key === 'cart' && <Cart rows={cart} edit={changeQuantity} close={close} checkout={() => open('checkout')} />}
        {checkout && <Checkout draft={draft} setDraft={setDraft} onBusy={value => { busyRef.current = value; setBusy(value); }} cart={cart} readCart={readCart} redirectToPayment={redirectToPayment} backToCart={backToCart}
          items={cart.map(({ id, size, qty }) => {
            const product = productsById.get(id);
            return { slug: product.slug, name: product.name, size, quantity: qty, lineTotalLkr: product.priceLkr * qty };
          })} />}
        {confirmed && <OrderConfirmed {...receipt} close={close} />}
      </section>
      {!confirmed && <Footer inside />}
    </dialog>
  </>;
}
