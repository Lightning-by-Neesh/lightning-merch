import { paymentPhone } from '../lib/phone.js';
import { useCallback, useEffect, useRef, useState } from 'react';

const payments = ['pending_payment', 'paid', 'failed', 'refunded'];
const fulfillments = ['new', 'packed', 'dispatched', 'cancelled'];
const money = value => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' }).format(value);
const label = value => value.replaceAll('_', ' ');
const safe = value => /^(?:\s*[=+\-@]|[\t\r\n])/.test(String(value ?? '')) ? "'" + value : value ?? '';
async function api(path, options = {}) {
  const response = await fetch('/api/admin/' + path, { ...options, headers: { 'Content-Type': 'application/json' } });
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error || 'Request failed.'), { status: response.status });
  return data;
}

const editable = ['payment_status', 'fulfillment_status', 'payment_reference', 'phone', 'email', 'residential_address'];
const date = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' });
const digits = value => value.replace(/\D/g, '');
const needsWhatsApp = order => order.payment_method !== 'onepay' && order.fulfillment_status !== 'cancelled' && order.payment_status === 'pending_payment' && !order.whatsapp_sent_at;
const itemText = item => item.quantity + 'x ' + item.name + ' (' + item.size + ')';

function CopyBankText({ order, disabled }) {
  const [copyState, setCopyState] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const message = `heyyy p cool huh, second design let’s go (the website’s not fully done yet as you prob saw but thought might as well let the bolt bolts get kits first so they don’t run out again) !!📣📣📣📣📣 to confirm the kit you reserved  transfer to this and send receipt:

Order Code: ${order.order_code}
Bank Name: NDB Bank
Account Name: PowerHouse Walter (Pvt) Ltd
Account Number: 111000419687

will reserve your order for a bit (24 hours) but if you can’t make the payment pls say so that someone else gets the chance to get it (make sure to put your order code in the transfer reference section)`;

  async function copy(event) {
    const button = event.currentTarget;
    clearTimeout(timer.current);
    let copied = false;
    try {
      await navigator.clipboard.writeText(message);
      copied = true;
    } catch {
      const field = document.createElement('textarea');
      field.className = 'clipboard-buffer';
      field.value = message;
      field.readOnly = true;
      document.body.append(field);
      try {
        field.select();
        copied = document.execCommand('copy');
      } catch { /* Show the selectable message if both copy methods fail. */ }
      finally {
        field.remove();
        button.focus({ preventScroll: true });
      }
    }
    setCopyState(copied ? 'copied' : 'manual');
    if (copied) timer.current = setTimeout(() => setCopyState(''), 2500);
  }

  return <div>
    <button type="button" className="secondary" disabled={disabled} onClick={copy}>{copyState === 'copied' ? 'Copied' : 'Copy bank text'}</button>
    {copyState === 'manual' && <label>Select and copy this message<textarea readOnly value={message} onFocus={event => event.target.select()} /></label>}
  </div>;
}

function OrderCard({ reconcile, order, edit, start, change, save, cancel, saving, editing, outreachId, markOutreach, feedback }) {
  const phone = digits(paymentPhone(order.phone) || order.phone);
  const draft = edit?.draft;
  return <article className={'order-card' + (edit ? ' editing' : '')}>
    <header><h2>{order.order_code}</h2><strong>{money(order.total_lkr)}</strong></header>
    <div className="badges">
      {order.payment_method === 'onepay' && <span className="badge">OnePay</span>}
      {[order.payment_status, order.fulfillment_status].map(value =>
        <span className="badge" data-state={value} key={value}>{label(value)}</span>)}
      {order.payment_method !== 'onepay' && <span className="badge outreach-badge" data-state={order.whatsapp_sent_at ? 'wa-sent' : 'wa-unsent'}>
        {order.whatsapp_sent_at ? 'WA sent' : 'WA not sent'}
      </span>}
    </div>
    {order.whatsapp_sent_at && <p className="outreach-meta">{date(order.whatsapp_sent_at)} · Sri Lanka time · {order.whatsapp_sent_by}</p>}
    <p>{date(order.created_at)} · Sri Lanka time</p>
    <h3>{order.customer_name}</h3>
    <p>{order.phone} · <a href={'https://wa.me/' + phone} target="_blank" rel="noreferrer">WhatsApp</a> · <a href={'tel:+' + phone}>Call</a></p>
    <p>{order.email}</p>
    <p className="address">{order.residential_address}</p>
    <ul>{order.items.map(item => <li key={item.slug + item.size}>{itemText(item)}</li>)}</ul>
    {order.payment_reference && <p>Payment reference {order.payment_reference}</p>}
    {order.updated_by && <p>Last updated {date(order.updated_at)} · {order.updated_by}</p>}
    {!edit ? <>
      {order.payment_method !== 'onepay' && <div className="outreach-actions">
        <CopyBankText order={order} disabled={!needsWhatsApp(order) || saving} />
        <button type="button" disabled={!needsWhatsApp(order) || saving || editing} onClick={() => markOutreach(order, true)}>
          {outreachId === order.id ? 'Marking…' : 'Mark WA sent'}
        </button>
      </div>}
      {order.payment_method === 'onepay' && order.payment_status === 'pending_payment' &&
        (order.payment_reference ? <button type="button" disabled={saving || editing} onClick={() => reconcile(order)}>Check with OnePay</button>
          : <p>Payment link not issued</p>)}
      <button type="button" className="secondary" disabled={saving} onClick={() => start(order)}>Edit order</button>
    </> :
      <form className="edit-form" onSubmit={save}><fieldset disabled={saving}>
        <div className="fields">{[['payment_status', payments], ['fulfillment_status', fulfillments]].map(([key, values]) =>
          <label key={key}>{label(key)}<select disabled={key === 'payment_status' && order.payment_method === 'onepay'} value={draft[key]} onChange={event => change(key, event.target.value)}>
            {values.map(value => <option key={value} value={value}
              disabled={key === 'fulfillment_status' && draft.payment_status !== 'paid' && ['packed', 'dispatched'].includes(value)}>
              {label(value)}</option>)}
          </select></label>)}</div>
        <label>Payment reference<input disabled={order.payment_method === 'onepay'} value={draft.payment_reference} maxLength={120} onChange={event => change('payment_reference', event.target.value)} /></label>
        <label className="unlock"><input type="checkbox" checked={edit.unlocked} onChange={event => change('unlocked', event.target.checked)} /> Unlock contact/address</label>
        {edit.unlocked && <>
          <div className="fields">
            <label>Phone<input type="tel" value={draft.phone} required onChange={event => change('phone', event.target.value)} /></label>
            <label>Email<input type="email" value={draft.email} required onChange={event => change('email', event.target.value)} /></label>
          </div>
          <label>Residential address<textarea value={draft.residential_address} required minLength={5} maxLength={500} onChange={event => change('residential_address', event.target.value)} /></label>
        </>}
        <div className="actions"><button disabled={!edit.dirty}>{saving ? 'Saving…' : 'Save changes'}</button>
          {order.whatsapp_sent_at && <button type="button" className="secondary" disabled={edit.dirty}
            onClick={() => markOutreach(edit.original, false)}>Mark WA unsent</button>}
          <button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
      </fieldset></form>}
    <p role="status">{feedback}</p>
  </article>;
}
export default function Admin() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [orders, setOrders] = useState([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [status, setStatus] = useState('');
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [outreachId, setOutreachId] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const loadRevision = useRef(0);
  const writing = useRef(false);
  const [feedback, setFeedback] = useState({});
  const changes = edit ? Object.fromEntries(editable.filter(key => edit.draft[key] !== edit.original[key]).map(key => [key, edit.draft[key]])) : {};
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    if (!dirty) return;
    function warn(event) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function leaveEdit() {
    if (writing.current || (dirty && !window.confirm('Discard unsaved order changes?'))) return false;
    setEdit(null);
    return true;
  }

  function start(order) {
    if (leaveEdit()) {
      loadRevision.current++;
      setFeedback(current => ({ ...current, [order.id]: '' }));
      setEdit({ original: order, draft: order, unlocked: false });
    }
  }

  function change(key, value) {
    setEdit(current => {
      if (key !== 'unlocked') return { ...current, draft: { ...current.draft, [key]: value } };
      if (value) return { ...current, unlocked: true };
      const { phone, email, residential_address } = current.original;
      return { ...current, unlocked: false, draft: { ...current.draft, phone, email, residential_address } };
    });
  }

  useEffect(() => { api('auth').then(setUser).catch(() => {}).finally(() => setChecking(false)); }, []);
  const load = useCallback(async () => {
    if (writing.current) return;
    const revision = ++loadRevision.current;
    try {
      const all = [];
      for (let page = 1; ; page++) {
        const data = await api('orders?limit=500&page=' + page);
        if (revision !== loadRevision.current) return;
        if (page === 1) setSheetsEnabled(data.sheetsEnabled === true);
        all.push(...data.orders);
        if (all.length >= data.count || data.orders.length === 0) break;
      }
      setLoaded(true);
      setOrders([...new Map(all.map(order => [order.id, order])).values()]);
    } catch (error) {
      if (revision !== loadRevision.current) return;
      setStatus(error.message);
      if (error.status === 401) { setUser(null); setLoaded(false); setOrders([]); setEdit(null); }
    }
  }, []);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => {
    if (!user || !autoRefresh || edit || saving) return;
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [user, autoRefresh, edit, saving, load]);

  async function reconcile(order) {
    if (writing.current || edit) return;
    writing.current = true;
    loadRevision.current++;
    setSaving(true);
    let message;
    try {
      const response = await fetch('/api/admin/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({action:'reconcile', orderCode:order.order_code}),
        signal: AbortSignal.timeout(20000)
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      message = 'Payment status: ' + label(result.status);
    } catch { message = 'Could not verify payment. Refresh orders and retry.'; }
    finally { writing.current = false; setSaving(false); }
    setFeedback(current => ({ ...current, [order.id]: message }));
    await load();
  }

  async function updateOrder(original, update, message, outreach = false) {
    if (writing.current) return;
    const { id, order_code: orderCode, version: expectedVersion } = original;
    writing.current = true;
    loadRevision.current++;
    setSaving(true);
    if (outreach) setOutreachId(id);
    setFeedback(current => ({ ...current, [id]: '' }));
    let refresh = false;
    try {
      const { order } = await api('orders', { method: 'PATCH', body: JSON.stringify({ orderCode, expectedVersion, ...update }) });
      setOrders(current => current.map(item => item.id === id ? order : item));
      if (!outreach || update.whatsapp_sent === false) setEdit(null);
      setFeedback(current => ({ ...current, [id]: message }));
      setStatus(orderCode + ': ' + message);
    } catch (error) {
      setFeedback(current => ({ ...current, [id]: error.message }));
      setStatus(orderCode + ': ' + error.message);
      if (outreach && error.status === 409) {
        if (update.whatsapp_sent === false) setEdit(null);
        refresh = true;
      }
    } finally {
      writing.current = false;
      setSaving(false);
      setOutreachId(null);
      if (refresh) load();
    }
  }

  function save(event) {
    event.preventDefault();
    if (!edit || !dirty || writing.current) return;
    if ((changes.payment_status === 'refunded' || changes.fulfillment_status === 'cancelled' ||
      ['phone', 'email', 'residential_address'].some(key => key in changes)) &&
      !window.confirm('Save these payment, cancellation or contact changes?')) return;
    updateOrder(edit.original, changes, 'Saved');
  }

  function markOutreach(order, sent) {
    if (sent && (!needsWhatsApp(order) || edit)) return;
    if (!sent && (dirty || !window.confirm('Mark this order as WA unsent? It may reappear in Needs WA text.'))) return;
    updateOrder(order, { whatsapp_sent: sent }, sent ? 'WA sent recorded.' : 'WA status reset.', true);
  }
  async function login(event) {
    event.preventDefault(); setBusy(true); setStatus('');
    const fields = new FormData(event.currentTarget);
    try {
      const session = await api('auth', { method: 'POST', body: JSON.stringify(Object.fromEntries(fields)) });
      setAutoRefresh(true);
      setUser(session);
    }
    catch (error) { setStatus(error.message); }
    finally { setBusy(false); }
  }
  const search = q.trim().toLowerCase();
  const phoneSearch = /^[+\d().\s-]+$/.test(search) ? digits(search) : '';
  const filtered = orders.filter(order =>
    ([order.order_code, order.customer_name, order.phone, order.email, order.payment_reference || ''].some(value => value.toLowerCase().includes(search)) ||
      (phoneSearch && (digits(order.phone).includes(phoneSearch) || digits(paymentPhone(order.phone) || '').includes(phoneSearch)))) &&
    (filter === 'Needs WA text' ? needsWhatsApp(order) :
      filter === 'All' || label(order.payment_status) === filter.toLowerCase() || order.fulfillment_status === filter.toLowerCase()));
  function exportCsv() {
    if (!window.confirm("Export the filtered orders? This CSV contains customers’ personal data.")) return;
    const rows = [['Order Code', 'Created At', 'Customer Name', 'Phone', 'Email', 'Address', 'Items', 'Total LKR', 'Payment Status', 'Payment Reference', 'Fulfillment Status', 'Consent At', 'Payment Method'],
      ...filtered.map(order => [order.order_code, order.created_at, order.customer_name, order.phone, order.email, order.residential_address, order.items.map(item => item.quantity + 'x ' + item.name + ' (' + item.size + ')').join('; '), order.total_lkr, order.payment_status, order.payment_reference, order.fulfillment_status, order.consent_at, order.payment_method])];
    const csv = rows.map(row => row.map(value => '"' + String(safe(value)).replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'lightning-orders.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (checking) return <main><p>Checking session…</p></main>;
  if (!user) return <main className="login"><h1>Lightning orders</h1><form onSubmit={login}><label>Email<input name="email" type="email" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form><p role="alert">{status}</p></main>;
  return <main>
    <header className="top"><h1>Lightning orders</h1><button onClick={async () => { if (!leaveEdit()) return; try { await api('auth', { method: 'DELETE' }); } catch (error) { setStatus(error.message); } finally { loadRevision.current++; setUser(null); setLoaded(false); setOrders([]); } }}>Sign out</button></header>
    {!loaded ? <p role="status">{status || "Loading orders…"}</p> : <section className="stats">{[['Total orders', orders.length], ['Pending payment', orders.filter(order => order.payment_status === 'pending_payment').length], ['Needs WA text', orders.filter(needsWhatsApp).length], ['Paid', orders.filter(order => order.payment_status === 'paid').length], ['Confirmed revenue', money(orders.filter(order => order.payment_status === 'paid' && order.fulfillment_status !== 'cancelled').reduce((sum, order) => sum + order.total_lkr, 0))]].map(([title, value]) => <div key={title}><span>{title}</span><strong>{value}</strong></div>)}</section>}
    <label>Search orders<input type="search" placeholder="Order code, payment reference, name, phone or email" value={q} onChange={event => { if (leaveEdit()) setQ(event.target.value); }} /></label>
    <nav className="filters" aria-label="Order filters">{['All', 'Needs WA text', 'Pending Payment', 'Paid', 'New', 'Packed', 'Dispatched', 'Cancelled'].map(value => <button aria-pressed={filter === value} key={value} onClick={() => { if (filter !== value && leaveEdit()) setFilter(value); }}>{value}</button>)}</nav>
    <div className="actions"><button disabled={!loaded} onClick={exportCsv}>Export CSV</button>{sheetsEnabled && <button disabled={busy} onClick={async () => { setBusy(true); try { const result = await api('sheets-sync', { method: 'POST' }); setStatus(result.skipped ? 'Google Sheets is not configured yet.' : 'Synced ' + result.synced + ' orders.'); } catch (error) { setStatus(error.message); } finally { setBusy(false); } }}>{busy ? 'Syncing…' : 'Sync to Google Sheet'}</button>}<button onClick={() => { if (leaveEdit()) load(); }}>Refresh orders</button>
      <button type="button" aria-pressed={autoRefresh} onClick={() => setAutoRefresh(current => !current)}>Auto-refresh (20s)</button>
      {autoRefresh && edit && <span>Paused while editing</span>}
    </div>
    <p role="status">{loaded && status}</p>{loaded && <p>{filtered.length} orders shown</p>}
    <div className="orders">{filtered.map(order =>
      <OrderCard reconcile={reconcile} key={order.id} order={order} edit={edit?.original.id === order.id ? { ...edit, dirty } : null}
        start={start} change={change} save={save} cancel={leaveEdit} saving={saving} editing={Boolean(edit)} outreachId={outreachId}
        markOutreach={markOutreach} feedback={feedback[order.id]} />
    )}</div>
  </main>;
}
