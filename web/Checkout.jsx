import { useEffect, useRef, useState } from 'react';
import { reserveRequest } from './checkout-session.js';

const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money = value => currency.format(value).toLowerCase();
const collectionNote = "collection at a lightning space since you're reserving before anyone else lightning space will be informed in a min.";

function Review({ items, total }) {
  return <section className="checkout-card" aria-label="order summary">
    <h2>order summary</h2>
    <ul className="checkout-lines">
      {items.map(item => <li key={item.slug + ':' + item.size}>
        <span>{item.name.toLowerCase()} · {item.size.toLowerCase()} × {item.quantity}</span>
        <span>{money(item.lineTotalLkr)}</span>
      </li>)}
    </ul>
    <p className="cart-total"><span>total</span><strong>{money(total)}</strong></p>
    <p className="collection-note">{collectionNote}</p>
  </section>;
}

export function Checkout({ cart, items, readCart, confirmed, backToCart, onBusy, draft, setDraft }) {
  const [submitting, setSubmitting] = useState(false);
  const consent = draft.consentGiven;
  const [error, setError] = useState('');
  const errorAlert = useRef(null);
  useEffect(() => {
    if (error) errorAlert.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [error]);
  const change = event => {
    const { name, value, checked, type } = event.target;
    setDraft(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };
  const inFlight = useRef(false);
  const invalidUnits = items.some(item => item.quantity > 20);

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || !consent || invalidUnits || !items.length) return;

    const fields = new FormData(event.currentTarget);
    const buyer = {
      customerName: fields.get('customerName').replace(/[\r\n]/g, '').trim(),
      phone: fields.get('phone').replace(/[\r\n]/g, '').trim(),
      email: fields.get('email').replace(/[\r\n]/g, '').trim(),
      residentialAddress: fields.get('residentialAddress').trim()
    };
    inFlight.current = true;
    setSubmitting(true);
    onBusy(true);
    setError('');
    try {
      const request = await reserveRequest(cart, readCart);
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          ...buyer, requestId: request.id, consentGiven: consent, company: fields.get('company'),
          items: items.map(({ slug, size, quantity }) => ({ slug, size, quantity }))
        })
      });
      const order = await response.json().catch(() => null);
      if (!response.ok || !order?.orderCode) {
        throw new Error(order?.error || 'We could not confirm your order. Try again with the same details.');
      }
      confirmed(order, request);
    } catch (failure) {
      const connectionIssue = failure instanceof TypeError || failure.name === 'TimeoutError';
      setError((connectionIssue ? 'We could not confirm your order. Try again with the same details.' :
        (failure.message || 'checkout could not be completed.')).toLowerCase());
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onBusy(false);
    }
  }

  if (!items.length) {
    return <section className="checkout-flow">
      <h1 id="title">checkout</h1>
      <p>your cart is empty.</p>
      <button type="button" className="continue-link" onClick={backToCart}>back to cart</button>
    </section>;
  }

  return <section className="checkout-flow">
    <section className="pre-reserve-intro" aria-labelledby="pre-reserve-heading">
      <h2 id="pre-reserve-heading">this is how pre-reserves work</h2>
      <p>being v honest this is a under-construction version of the website so there’s no payment portal on here that’s way too complicated haha (to reserve basically select what you want and transfer to the bank deets provided and that’s it)</p>
      <p>collection can be done at a lighting space but since this is pre-reserve you’ll get a message when it’s ready and which space to get it atttt !!!</p>
      <p>hey p cool huh last time everything avail was gone in under 2 hours, this time making sure the bolt bolts get access first📣📣📣</p>
    </section>
    <h1 id="title">checkout</h1>
    <Review items={items} total={items.reduce((sum, item) => sum + item.lineTotalLkr, 0)} />
    <form className="checkout-card checkout-form" onSubmit={submit}>
      <h2>your details</h2>
      <fieldset disabled={submitting}>
        <label htmlFor="customer-name">full name</label>
        <input id="customer-name" name="customerName" value={draft.customerName} onChange={change} autoComplete="name" required minLength={2} maxLength={120} />
        <label htmlFor="customer-phone">phone / whatsapp number</label>
        <input id="customer-phone" name="phone" value={draft.phone} onChange={change} type="tel" autoComplete="tel" required minLength={7} maxLength={30} />
        <label htmlFor="customer-email">email address</label>
        <input id="customer-email" name="email" value={draft.email} onChange={change} type="email" autoComplete="email" required maxLength={254} />
        <label htmlFor="residential-address">residential address</label>
        <textarea id="residential-address" name="residentialAddress" value={draft.residentialAddress} onChange={change} autoComplete="street-address"
          required minLength={5} maxLength={500} rows={3} />
        <div hidden aria-hidden="true">
          <label htmlFor="company">company</label>
          <input id="company" name="company" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="checkout-consent">
          <input id="order-consent" name="consentGiven" type="checkbox" checked={consent}
            onChange={change} required />
          <div>
            <label htmlFor="order-consent">i consent to lightning collecting and saving my personal details (name, phone number, email, and residential address) to process and fulfill this order.</label>
            {' '}<a href="/info/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a>
          </div>
        </div>
      </fieldset>
      {invalidUnits && <p className="checkout-error" role="alert">return to the cart and reduce each product and size to 20 items or fewer.</p>}
      {error && <p className="checkout-error" role="alert" ref={errorAlert}>{error}</p>}
      <button type="submit" className="buy" disabled={submitting || !consent || invalidUnits}>
        {submitting ? 'placing your order…' : 'place order'}
      </button>
    </form>
    <button type="button" className="continue-link" onClick={backToCart} disabled={submitting}>back to cart</button>
  </section>;
}

function CopyButton({ value, label, copied }) {
  const [manual, setManual] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function showCopied(success) {
    clearTimeout(timer.current);
    setManual(!success);
    setIsCopied(success);
    if (success) timer.current = setTimeout(() => setIsCopied(false), 2500);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      showCopied(true);
      return;
    } catch { /* Try copying from a selectable field inside the dialog. */ }
    const active = document.activeElement;
    const field = document.createElement('textarea');
    field.value = value;
    field.readOnly = true;
    field.className = 'copy-buffer';
    (active?.closest('dialog') || document.body).append(field);
    let copiedWithFallback = false;
    try {
      field.select();
      field.setSelectionRange(0, value.length);
      copiedWithFallback = document.execCommand('copy');
    } catch { /* The browser may disable both copy methods. */ }
    finally {
      field.remove();
      active?.focus({ preventScroll: true });
    }
    showCopied(copiedWithFallback);
  }
  return <div>
    <button type="button" className="checkout-copy" onClick={copy}>{isCopied ? 'copied' : label}</button>
    <span className="sr-only" role="status">{isCopied ? copied : ''}</span>
    {manual && <p className="checkout-copy-help" role="status">select the value and copy it manually.</p>}
    {manual && <textarea className="manual-copy" aria-label={label + ' text'} readOnly value={value} onFocus={event => event.target.select()} />}
  </div>;
}

export function OrderConfirmed({ order, close }) {
  return <section className="checkout-flow final-step">
    <h1 id="title" tabIndex={-1}>final step</h1>
    <div className="receipt-next">
      <p>your order is saved, only payment is pending to absolutely confirm this</p>
      <p>we'll text you deets make sure you screenshot your order code</p>
    </div>
    <section className="checkout-card receipt-card" aria-label="order code">
      <h2>order code</h2>
      <p className="receipt-code">{order.orderCode.toLowerCase()}</p>
      <CopyButton value={order.orderCode} label="copy code" copied="order code copied." />
    </section>
    <Review items={order.items} total={order.totalLkr} />
    <button type="button" className="continue-link" onClick={close}>← keep browsing</button>
  </section>;
}
