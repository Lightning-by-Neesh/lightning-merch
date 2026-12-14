import { useEffect, useRef, useState } from 'react';
import { reserveRequest } from './checkout-session.js';

const currency = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money = value => currency.format(value).toLowerCase();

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
  </section>;
}

export function Checkout({ cart, items, readCart, confirmed, backToCart, onBusy, draft, setDraft }) {
  const [submitting, setSubmitting] = useState(false);
  const [availability, setAvailability] = useState('checking');
  const [availabilityRetry, setAvailabilityRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/orders', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
      .then(async response => response.ok && (await response.json()).available === true)
      .then(available => { if (!controller.signal.aborted) setAvailability(available ? 'ready' : 'unavailable'); })
      .catch(() => { if (!controller.signal.aborted) setAvailability('unavailable'); });
    return () => controller.abort();
  }, [availabilityRetry]);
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
    if (inFlight.current || availability !== 'ready' || !consent || invalidUnits || !items.length) return;

    const fields = new FormData(event.currentTarget);
    const buyer = {
      customerName: fields.get('customerName').replace(/[\r\n]/g, '').trim(),
      phone: fields.get('phone').replace(/[\r\n]/g, '').trim(),
      email: fields.get('email').replace(/[\r\n]/g, '').trim(),
      residentialAddress: fields.get('residentialAddress').trim(),
      city: fields.get('city').trim()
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
    <h1 id="title">checkout</h1>
    <section className="pre-reserve-intro" aria-labelledby="pre-reserve-heading">
      <h2 id="pre-reserve-heading">payment and collection</h2>
      <p>this staging checkout uses PayHere’s sandbox for simulated payments in LKR.</p>
      <p><strong>pickup only at Lightning points.</strong> we’ll message you with your pickup location and time once your kit is ready. home delivery is unavailable.</p>
    </section>
    <Review items={items} total={items.reduce((sum, item) => sum + item.lineTotalLkr, 0)} />
    <form className="checkout-card checkout-form" onSubmit={submit}>
      <h2>your details</h2>
      {availability === 'checking' && <p role="status">checking PayHere Sandbox…</p>}
      {availability === 'unavailable' && <div role="status">
        <p>PayHere Sandbox is unavailable on this staging site. Your cart is still saved.</p>
        <button type="button" className="continue-link" onClick={() => {
          setAvailability('checking');
          setAvailabilityRetry(value => value + 1);
        }}>check again</button>
      </div>}
      <fieldset disabled={submitting || availability !== 'ready'}>
        <label htmlFor="customer-name">full name</label>
        <input id="customer-name" name="customerName" value={draft.customerName} onChange={change} autoComplete="name" required minLength={2} maxLength={120} />
        <label htmlFor="customer-phone">phone / whatsapp number</label>
        <input id="customer-phone" name="phone" value={draft.phone} onChange={change} type="tel" autoComplete="tel" required minLength={7} maxLength={30} />
        <label htmlFor="customer-email">email address</label>
        <input id="customer-email" name="email" value={draft.email} onChange={change} type="email" autoComplete="email" required maxLength={254} />
        <label htmlFor="residential-address">billing address for PayHere</label>
        <textarea id="residential-address" name="residentialAddress" value={draft.residentialAddress} onChange={change} autoComplete="billing street-address"
          required minLength={5} maxLength={500} rows={3} />
        <label htmlFor="customer-city">city</label>
        <input id="customer-city" name="city" value={draft.city} onChange={change} autoComplete="billing address-level2" required minLength={2} maxLength={80} />
        <div hidden aria-hidden="true">
          <label htmlFor="company">company</label>
          <input id="company" name="company" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="checkout-consent">
          <input id="order-consent" name="consentGiven" type="checkbox" checked={consent}
            onChange={change} required />
          <div>
            <label htmlFor="order-consent">i consent to lightning collecting and saving my personal details (name, phone number, email, address, and city) and sharing the details needed by PayHere to process and fulfill this order.</label>
            {' '}<a href="/info/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a>
          </div>
        </div>
      </fieldset>
      {invalidUnits && <p className="checkout-error" role="alert">return to the cart and reduce each product and size to 20 items or fewer.</p>}
      {error && <p className="checkout-error" role="alert" ref={errorAlert}>{error}</p>}
      <button type="submit" className="buy" disabled={submitting || availability !== 'ready' || !consent || invalidUnits}>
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

function submitPayHere(form) {
  if (form.action !== 'https://sandbox.payhere.lk/pay/checkout') {
    throw new Error('Payment could not be opened. Please contact Lightning.');
  }
  const redirect = document.createElement('form');
  redirect.method = 'POST';
  redirect.action = form.action;
  for (const [name, value] of Object.entries(form.fields)) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    redirect.append(field);
  }
  document.body.append(redirect);
  redirect.submit();
  redirect.remove();
}

const paymentMessages = {
  paid: 'payment confirmed. we’ll message you when your kit is ready.',
  failed: 'PayHere reported an unsuccessful payment. you can try again below.',
  refunded: 'your payment has been marked refunded.',
  charged_back: 'PayHere reported a chargeback. contact Lightning with your order code for help.',
  pending_payment: 'your order is saved. we’ll show the result here once PayHere verifies your payment.'
};

function PayHerePayment({ order, accessToken }) {
  const [payment, setPayment] = useState({ status: order.paymentStatus, canPay: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const activeRequest = useRef(false);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    let timeout;
    let polls = 0;

    async function poll() {
      try {
        const response = await fetch('/api/payhere', {
          headers: { Authorization: 'Bearer ' + accessToken },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.status) throw new Error(result?.error || 'Payment status could not be checked.');
        setPayment(result);
        if (result.status !== 'pending_payment' || result.canPay) setError('');
        if (result.status === 'pending_payment' && !result.canPay && ++polls < 20) {
          timeout = setTimeout(poll, 3000);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      }
    }

    poll();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [accessToken, refresh]);

  async function pay() {
    if (activeRequest.current) return;
    activeRequest.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/payhere', {
        method: 'POST', headers: { Authorization: 'Bearer ' + accessToken },
        signal: AbortSignal.timeout(12000)
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.fields) throw new Error(result?.error || 'Payment could not be opened.');
      setPayment({ status: 'pending_payment', canPay: false });
      submitPayHere(result);
    } catch (failure) {
      setError(failure.message);
      setRefresh(value => value + 1);
    } finally {
      activeRequest.current = false;
      setBusy(false);
    }
  }

  return <div className="receipt-next">
    <p role="status">{paymentMessages[payment.status]}</p>
    {payment.status === 'pending_payment' && !payment.canPay && new URLSearchParams(location.search).get('payment') === 'cancelled' &&
      <p>You returned from PayHere. Wait for the payment result before trying again, or contact Lightning with your order code.</p>}
    {!accessToken && <p>Open the order in the browser where you checked out or contact Lightning with your order code.</p>}
    {payment.canPay && <button type="button" className="buy" onClick={pay} disabled={busy}>
      {busy ? 'opening PayHere…' : 'pay with PayHere'}
    </button>}
    {accessToken && ['pending_payment', 'failed'].includes(payment.status) &&
      <button type="button" className="continue-link" disabled={busy} onClick={() => setRefresh(value => value + 1)}>check payment status</button>}
    {error && <p className="checkout-error" role="alert">{error}</p>}
  </div>;
}

export function OrderConfirmed({ order, accessToken, close }) {
  if (!order) return <section className="checkout-flow final-step">
    <h1 id="title" tabIndex={-1}>check your order</h1>
    <p>Open the receipt in the browser you used to check out, or contact Lightning with your order code for help.</p>
    <a className="continue-link" href="/info/contact.html">contact Lightning</a>
    <button type="button" className="continue-link" onClick={close}>← keep browsing</button>
  </section>;

  return <section className="checkout-flow final-step">
    <h1 id="title" tabIndex={-1}>{order.paymentMethod === 'payhere' ? 'order and payment' : 'reservation saved'}</h1>
    {order.paymentMethod === 'payhere' ? <PayHerePayment order={order} accessToken={accessToken} /> : <div className="receipt-next">
      <p>payment is pending. we’ll text you the transfer details.</p>
      <p>save your order code below to use as your payment reference.</p>
    </div>}
    <section className="checkout-card receipt-card" aria-label="order code">
      <h2>order code</h2>
      <p className="receipt-code">{order.orderCode.toLowerCase()}</p>
      <CopyButton value={order.orderCode} label="copy code" copied="order code copied." />
    </section>
    <Review items={order.items} total={order.totalLkr} />
    <p><strong>pickup only at Lightning points.</strong> wait for a message confirming the location and time, then bring your order code.</p>
    <button type="button" className="continue-link" onClick={close}>← keep browsing</button>
  </section>;
}
