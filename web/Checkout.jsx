import { paymentPhone, phoneHint } from '../lib/phone.js';
import { useEffect, useRef, useState } from 'react';
import { reserveRequest, sandbox, paymentTest } from './checkout-session.js';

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

export function Checkout({ cart, items, readCart, redirectToPayment, backToCart, onBusy, draft, setDraft }) {
  if (paymentTest) items = [{slug:'payment-test', name:'Live payment test', size:'N/A', quantity:1, lineTotalLkr:50}];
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
    if (!paymentPhone(buyer.phone)) {
      setError(phoneHint);
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    onBusy(true);
    setError('');
    let leaving = false;
    try {
      const request = await reserveRequest(cart, readCart);
      const response = await fetch(paymentTest ? '/api/admin/payment-test' : sandbox ? '/api/admin/sandbox' : '/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          ...buyer, requestId: request.id, consentGiven: consent, company: fields.get('company'),
          items: items.map(({ slug, size, quantity }) => ({ slug, size, quantity }))
        })
      });
      const order = await response.json().catch(() => null);
      if (paymentTest && response.status === 401) throw Error('Sign in at /admin in this browser first.');
      if (sandbox && response.status === 401) throw Error('Sign in at /admin/sandbox in this browser, then try again.');
      if (!response.ok || !order?.orderCode) {
        throw new Error(order?.error || 'We could not confirm your order. Try again with the same details.');
      }
      if (order.totalLkr !== items.reduce((total, item) => total + item.lineTotalLkr, 0)) {
        throw new Error('The price changed. Refresh the shop and review your total before paying.');
      }
      const paymentResponse = await fetch(sandbox ? '/api/admin/sandbox' : '/api/onepay', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', requestId: request.id })
      });
      const payment = await paymentResponse.json().catch(() => ({}));
      if (!paymentResponse.ok || !payment.redirectUrl) {
        throw new Error(payment.error || 'Payment could not start. Your cart is saved. Try again.');
      }
      redirectToPayment({ ...order, paymentMethod: 'onepay' }, request, payment.redirectUrl);
      leaving = true;
    } catch (failure) {
      const connectionIssue = failure instanceof TypeError || failure.name === 'TimeoutError';
      setError((connectionIssue ? 'We could not confirm your order. Try again with the same details.' :
        (failure.message || 'checkout could not be completed.')).toLowerCase());
    } finally {
      if (!leaving) {
        inFlight.current = false;
        setSubmitting(false);
        onBusy(false);
      }
    }
  }

  if (!items.length) {
    return <section className="checkout-flow">
      <h1 id="title">{paymentTest ? 'live payment test' : sandbox ? 'sandbox · test cards only' : 'checkout'}</h1>
      <p>your cart is empty.</p>
      <button type="button" className="continue-link" onClick={backToCart}>back to cart</button>
    </section>;
  }

  return <section className="checkout-flow">
    <h1 id="title">{paymentTest ? 'live payment test' : sandbox ? 'sandbox · test cards only' : 'checkout'}</h1>
    <section className="pre-reserve-intro" aria-labelledby="pre-reserve-heading">
      <h2 id="pre-reserve-heading">payment and collection</h2>
      {paymentTest ? <p>real LKR 50 charge · no merchandise or pickup</p> : sandbox ? <p>use sample details and a test card. no charge or pickup.</p> :
        <p>pickup only at lightning spaces. we’ll message you with the pickup location and time once your kit is ready. home delivery is unavailable.</p>}
    </section>
    <Review items={items} total={items.reduce((sum, item) => sum + item.lineTotalLkr, 0)} />
    <form className="checkout-card checkout-form" onSubmit={submit}>
      <h2>your details</h2>
      <fieldset disabled={submitting}>
        <label htmlFor="customer-name">full name</label>
        <input id="customer-name" name="customerName" value={draft.customerName} onChange={change} autoComplete="name" required minLength={2} maxLength={120} />
        <label htmlFor="customer-phone">phone / whatsapp number</label>
        <input id="customer-phone" name="phone" value={draft.phone} onChange={change} type="tel" placeholder="077 123 4567" autoComplete="tel" required minLength={7} maxLength={30} />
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
        {submitting ? 'opening secure checkout…' : 'continue to payment'}
      </button>
    </form>
    {!paymentTest && <button type="button" className="continue-link" onClick={backToCart} disabled={submitting}>back to cart</button>}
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
  const online = Boolean(order.requestId);
  const [state, setState] = useState({status: online ? 'checking' : 'unverified'});
  const [check, setCheck] = useState(0);
  const [resume, setResume] = useState('');
  const retry = useRef(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!online) return;
    let active = true;
    let timer;
    let attempts = 0;
    async function refresh() {
      try {
        const response = await fetch(sandbox ? '/api/admin/sandbox' : '/api/onepay', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({action: 'status', requestId: order.requestId})
        });
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!active) return;
        if (result.orderCode !== order.orderCode || !Array.isArray(result.items) ||
            !Number.isSafeInteger(result.totalLkr) || result.totalLkr <= 0) throw Error();
        setMessage('');
        setState(result);
        const key = 'payment-' + order.requestId;
        const returning = retry.current;
        retry.current = false;
        try {
          if (result.status !== 'pending_payment' || result.cancelled) sessionStorage.removeItem(key);
          const link = sessionStorage.getItem(key);
          if (link && /^https:\/\/([a-z0-9-]+\.)*onepay\.lk\//i.test(link)) {
            setResume(link);
            if (returning) location.assign(link);
          }
        } catch { /* Verification also works without session storage. */ }
        if (result.status !== 'pending_payment' || result.cancelled) return;
      } catch {
        retry.current = false;
        if (active) setMessage('Could not verify payment yet. Keep your order code and refresh to check again.');
      }
      if (active && ++attempts < 5) timer = setTimeout(refresh, 5000);
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [order.requestId, order.orderCode, online, check]);
  function verify(continuePayment) {
    retry.current = continuePayment;
    setMessage('');
    setState({status: 'checking'});
    setCheck(value => value + 1);
  }
  const isTest = order.items.some(item => item.slug === 'payment-test');
  const paid = state.status === 'paid' && !state.cancelled;
  const pending = state.status === 'pending_payment' && !state.cancelled;
  return <section className="checkout-flow final-step">
    <h1 id="title" tabIndex={-1}>{paid ? 'payment received' : pending ? 'payment pending' : 'order status'}</h1>
    <div className="receipt-next" aria-live="polite">
      {message ? <p role="alert">{message}</p> : <p>{paid ? (isTest ? 'live payment test complete.' : 'your tank order is confirmed.') :
        state.cancelled ? 'this order was cancelled. contact lightning if you paid.' :
        state.status === 'checking' ? 'checking your payment…' :
        pending ? 'if you already paid, check the status before trying again.' : 'payment ' + state.status + '.'}</p>}
      {online && (pending || message) && <>
        {pending && resume && !message && <button className="buy" onClick={() => verify(true)}>resume payment</button>}
        <button className="continue-link" onClick={() => verify(false)}>check payment status</button>
      </>}
      {!paid && <p>keep this order code for support.</p>}
      {pending && !resume && <a className="continue-link" href="/info/contact.html">contact lightning</a>}
    </div>
    <section className="checkout-card receipt-card" aria-label="order code">
      <h2>order code</h2>
      <p className="receipt-code">{order.orderCode.toLowerCase()}</p>
      <CopyButton value={order.orderCode} label="copy code" copied="order code copied." />
    </section>
    <Review items={state.items ?? order.items} total={state.totalLkr ?? order.totalLkr} />
    {sandbox ? <p>sandbox · no real payment or pickup. <a href="/admin/sandbox">check test orders</a></p> :
      paid && !isTest && <p><strong>pickup only at lightning spaces.</strong> wait for a message confirming the location and time, then bring your order code.</p>}
    <button type="button" className="continue-link" onClick={close}>{paymentTest ? 'view admin orders' : '← keep browsing'}</button>
  </section>;
}
