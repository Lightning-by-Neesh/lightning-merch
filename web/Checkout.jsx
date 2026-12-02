import { useEffect, useRef, useState } from 'react';
import { reserveRequest } from './checkout-session.js';

const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' });
export const money = value => currency.format(value);
const payments = {
  bank: import.meta.env.VITE_BANK_NAME?.trim() || 'NDB Bank',
  accountName: import.meta.env.VITE_BANK_ACCOUNT_NAME?.trim() || 'PowerHouse Walter (Pvt) Ltd',
  accountNumber: import.meta.env.VITE_BANK_ACCOUNT_NUMBER?.trim() || '111000419687',
  branch: import.meta.env.VITE_BANK_BRANCH?.trim(),
  whatsapp: import.meta.env.VITE_WHATSAPP_NUMBER?.replace(/\D/g, '') || '94766672557'
};

function Review({ items, total, beforeOrder = false }) {
  return <section className="checkout-card" aria-label="Order summary">
    <h2>Order summary</h2>
    <ul className="checkout-lines">
      {items.map(item => <li key={item.slug + ':' + item.size}>
        <span>{item.name} · {item.size} × {item.quantity}</span>
        <span>{money(item.lineTotalLkr)}</span>
      </li>)}
    </ul>
    <p className="cart-total"><span>Total (LKR)</span><strong>{money(total)}</strong></p>
    <p>Free islandwide delivery.</p>
    {beforeOrder && <p>Pay by NDB Bank transfer to PowerHouse Walter (Pvt) Ltd, then send your payment slip on WhatsApp for verification.</p>}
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
      setError(connectionIssue ? 'We could not confirm your order. Try again with the same details.' :
        (failure.message || 'Checkout could not be completed.'));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onBusy(false);
    }
  }

  if (!items.length) {
    return <section className="checkout-flow">
      <h1 id="title">Checkout</h1>
      <p>Your cart is empty.</p>
      <button type="button" className="continue-link" onClick={backToCart}>← Back to cart</button>
    </section>;
  }

  return <section className="checkout-flow">
    <h1 id="title">Checkout</h1>
    <Review beforeOrder items={items} total={items.reduce((sum, item) => sum + item.lineTotalLkr, 0)} />
    <form className="checkout-card checkout-form" onSubmit={submit}>
      <h2>Your details</h2>
      <fieldset disabled={submitting}>
        <label htmlFor="customer-name">Full Name</label>
        <input id="customer-name" name="customerName" value={draft.customerName} onChange={change} autoComplete="name" required minLength={2} maxLength={120} />
        <label htmlFor="customer-phone">Phone / WhatsApp Number</label>
        <input id="customer-phone" name="phone" value={draft.phone} onChange={change} type="tel" autoComplete="tel" required minLength={7} maxLength={30} />
        <label htmlFor="customer-email">Email Address</label>
        <input id="customer-email" name="email" value={draft.email} onChange={change} type="email" autoComplete="email" required maxLength={254} />
        <label htmlFor="residential-address">Residential Address</label>
        <textarea id="residential-address" name="residentialAddress" value={draft.residentialAddress} onChange={change} autoComplete="street-address"
          required minLength={5} maxLength={500} rows={3} />
        <div hidden aria-hidden="true">
          <label htmlFor="company">Company</label>
          <input id="company" name="company" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="checkout-consent">
          <input id="order-consent" name="consentGiven" type="checkbox" checked={consent}
            onChange={change} required />
          <div>
            <label htmlFor="order-consent">I consent to Lightning collecting and saving my personal details (name, phone number, email, and residential address) to process and fulfill this order.</label>
            {' '}<a href="/info/privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a>
          </div>
        </div>
      </fieldset>
      {invalidUnits && <p className="checkout-error" role="alert">Return to the cart and reduce each product and size to 20 items or fewer.</p>}
      {error && <p className="checkout-error" role="alert" ref={errorAlert}>{error}</p>}
      <button type="submit" className="buy" disabled={submitting || !consent || invalidUnits}>
        {submitting ? 'Placing your order…' : 'Place order'}
      </button>
    </form>
    <button type="button" className="continue-link" onClick={backToCart} disabled={submitting}>← Back to cart</button>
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
    <button type="button" className="checkout-copy" onClick={copy}>{isCopied ? 'Copied ✓' : label}</button>
    <span className="sr-only" role="status">{isCopied ? copied : ''}</span>
    {manual && <p className="checkout-copy-help" role="status">Select the value and copy it manually.</p>}
    {manual && <textarea className="manual-copy" aria-label={label + ' text'} readOnly value={value} onFocus={event => event.target.select()} />}
  </div>;
}

export function OrderConfirmed({ order, close }) {
  const paymentStatus = {
    pending_payment: 'Payment is pending.',
    paid: 'Payment has been received.',
    failed: 'Payment could not be confirmed.',
    refunded: 'Payment has been refunded.'
  }[order.paymentStatus];
  const message = [
    `Lightning order ${order.orderCode}`,
    ...order.items.map(item => `${item.name} · Size ${item.size} × ${item.quantity} · ${money(item.lineTotalLkr)}`),
    `Total (LKR): ${money(order.totalLkr)}`
  ].join('\n');
  const whatsappUrl = `https://wa.me/${payments.whatsapp}?text=${encodeURIComponent(message)}`;

  return <section className="checkout-flow">
    <h1 id="title">Order Confirmed</h1>
    <p>We’ve saved your order. {paymentStatus}</p>
    <p>Screenshot this screen or copy your Order Code before switching to your banking app.</p>
    <section className="checkout-card" aria-label="Order code">
      <h2>Order Code</h2>
      <p className="receipt-code">{order.orderCode}</p>
      <CopyButton value={order.orderCode} label="Copy Code" copied="Order code copied." />
    </section>
    <Review items={order.items} total={order.totalLkr} />
    {order.paymentStatus === 'pending_payment' && <section className="checkout-card" aria-label="Bank transfer details">
      <h2>Bank Transfer Details</h2>
      <dl className="bank-details">
        <dt>Bank Name</dt><dd>{payments.bank}</dd>
        <dt>Account Name</dt><dd>{payments.accountName}</dd>
        <dt>Account Number</dt><dd className="copyable">{payments.accountNumber}</dd>
        {payments.branch && <><dt>Branch</dt><dd>{payments.branch}</dd></>}
      </dl>
      <CopyButton value={payments.accountNumber} label="Copy Account Number" copied="Account number copied." />
      <p>Use your Order Code (<strong>{order.orderCode}</strong>) as the bank transfer reference, then send your payment slip on WhatsApp.</p>
      <div className="whatsapp-actions">
        <a className="buy" href={whatsappUrl}>Send Order on WhatsApp</a>
        <CopyButton value={message} label="Copy WhatsApp Message" copied="WhatsApp message copied." />
      </div>
    </section>}
    <button type="button" className="continue-link" onClick={close}>← Keep browsing</button>
  </section>;
}
