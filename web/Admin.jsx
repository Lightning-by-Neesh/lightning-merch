import { isPrelaunch, ordersForView } from './order-view.js';
import { paymentPhone } from '../lib/phone.js';
import { useCallback, useEffect, useRef, useState } from 'react';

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

const editable = ['fulfillment_status', 'phone', 'email', 'residential_address'];
const date = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' });
const digits = value => value.replace(/\D/g, '');
const readyToPack = order => order.payment_status === 'paid' && order.fulfillment_status === 'new' && !order.items.some(item => item.slug === 'payment-test');
const itemText = item => item.quantity + 'x ' + item.name + ' (' + item.size + ')';

function OrderCard({ reconcile, order, edit, start, change, save, cancel, saving, editing, feedback }) {
  const phone = digits(paymentPhone(order.phone) || order.phone);
  const draft = edit?.draft;
  return <article className={'order-card' + (edit ? ' editing' : '')}>
    <header><h2>{order.order_code}</h2><strong>{money(order.total_lkr)}</strong></header>
    <div className="badges">
      {isPrelaunch(order) && <span className="badge">Prelaunch · verify before packing</span>}
      <span className="badge">{order.payment_method === 'onepay' ? 'OnePay'
        : order.payment_method === 'whatsapp_bank_transfer' && (order.whatsapp_sent_at || order.payment_reference || ['paid', 'refunded'].includes(order.payment_status))
          ? 'Bank transfer (historical)' : 'No confirmed payment method'}</span>
      {[order.payment_status, order.fulfillment_status].map(value =>
        <span className="badge" data-state={value} key={value}>{label(value)}</span>)}
    </div>
    {order.whatsapp_sent_at && <p className="outreach-meta">WhatsApp sent {date(order.whatsapp_sent_at)} · Sri Lanka time · {order.whatsapp_sent_by}</p>}
    <p>{date(order.created_at)} · Sri Lanka time</p>
    <h3>{order.customer_name}</h3>
    <p>{order.phone} · <a href={'https://wa.me/' + phone} target="_blank" rel="noreferrer">WhatsApp</a> · <a href={'tel:+' + phone}>Call</a></p>
    <p>{order.email}</p>
    <p className="address">{order.residential_address}</p>
    <ul>{order.items.map(item => <li key={item.slug + item.size}>{itemText(item)}</li>)}</ul>
    {order.payment_reference && <p>Payment reference {order.payment_reference}</p>}
    {order.updated_by && <p>Last updated {date(order.updated_at)} · {order.updated_by}</p>}
    {!edit ? <>
      {order.payment_method === 'onepay' && order.payment_status === 'pending_payment' &&
        (order.payment_reference ? <button type="button" disabled={saving || editing} onClick={() => reconcile(order)}>Check with OnePay</button>
          : <p>Payment link not issued</p>)}
      <button type="button" className="secondary" disabled={saving} onClick={() => start(order)}>Edit order</button>
    </> :
      <form className="edit-form" onSubmit={save}><fieldset disabled={saving}>
        <div className="fields">{[['fulfillment_status', fulfillments]].map(([key, values]) =>
          <label key={key}>{label(key)}<select value={draft[key]} onChange={event => change(key, event.target.value)}>
            {values.map(value => <option key={value} value={value}
              disabled={key === 'fulfillment_status' && order.payment_status !== 'paid' && ['packed', 'dispatched'].includes(value)}>
              {label(value)}</option>)}
          </select></label>)}</div>
        <label className="unlock"><input type="checkbox" checked={edit.unlocked} onChange={event => change('unlocked', event.target.checked)} /> Unlock contact/address</label>
        {edit.unlocked && <>
          <div className="fields">
            <label>Phone<input type="tel" value={draft.phone} required onChange={event => change('phone', event.target.value)} /></label>
            <label>Email<input type="email" value={draft.email} required onChange={event => change('email', event.target.value)} /></label>
          </div>
          <label>Residential address<textarea value={draft.residential_address} required minLength={5} maxLength={500} onChange={event => change('residential_address', event.target.value)} /></label>
        </>}
        <div className="actions"><button disabled={!edit.dirty}>{saving ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="secondary" onClick={cancel}>Cancel</button></div>
      </fieldset></form>}
    <p role="status">{feedback}</p>
  </article>;
}
export default function Admin() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [allOrders, setOrders] = useState([]);
  const [includeTests, setIncludeTests] = useState(false);
  const orders = ordersForView(allOrders, includeTests);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [status, setStatus] = useState('');
  const [sheetsEnabled, setSheetsEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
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

  async function updateOrder(original, update, message) {
    if (writing.current) return;
    const { id, order_code: orderCode, version: expectedVersion } = original;
    writing.current = true;
    loadRevision.current++;
    setSaving(true);
    setFeedback(current => ({ ...current, [id]: '' }));
    try {
      const { order } = await api('orders', { method: 'PATCH', body: JSON.stringify({ orderCode, expectedVersion, ...update }) });
      setOrders(current => current.map(item => item.id === id ? order : item));
      setEdit(null);
      setFeedback(current => ({ ...current, [id]: message }));
      setStatus(orderCode + ': ' + message);
    } catch (error) {
      setFeedback(current => ({ ...current, [id]: error.message }));
      setStatus(orderCode + ': ' + error.message);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function save(event) {
    event.preventDefault();
    if (!edit || !dirty || writing.current) return;
    if ((changes.fulfillment_status === 'cancelled' ||
      ['phone', 'email', 'residential_address'].some(key => key in changes)) &&
      !window.confirm('Save these cancellation or contact changes?')) return;
    updateOrder(edit.original, changes, 'Saved');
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
    (filter === 'Ready to pack' ? readyToPack(order) :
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
    {!loaded ? <p role="status">{status || "Loading orders…"}</p> : <section className="stats">{[['Total orders', orders.length], ['Pending payment', orders.filter(order => order.payment_status === 'pending_payment').length], ['Ready to pack', orders.filter(readyToPack).length], ['Paid', orders.filter(order => order.payment_status === 'paid').length], ['Confirmed revenue', money(orders.filter(order => order.payment_status === 'paid' && order.fulfillment_status !== 'cancelled').reduce((sum, order) => sum + order.total_lkr, 0))]].map(([title, value]) => <div key={title}><span>{title}</span><strong>{value}</strong></div>)}</section>}
    {loaded && <div className="actions">
      <button type="button" aria-pressed={includeTests} onClick={() => {
        if (leaveEdit()) { setIncludeTests(!includeTests); setFilter('All'); setQ(''); }
      }}>{includeTests ? 'Show customer orders only' : 'Include prelaunch orders'}</button>
      <span>{includeTests ? 'Full history including test payments' : 'Customer totals exclude ' + (allOrders.length - orders.length) + ' pending prelaunch orders. All paid orders are included.'}</span>
    </div>}
    <label>Search orders<input type="search" placeholder="Order code, payment reference, name, phone or email" value={q} onChange={event => { if (leaveEdit()) setQ(event.target.value); }} /></label>
    <nav className="filters" aria-label="Order filters">{['All', 'Ready to pack', 'Pending Payment', 'Paid', 'New', 'Packed', 'Dispatched', 'Cancelled'].map(value => <button aria-pressed={filter === value} key={value} onClick={() => { if (filter !== value && leaveEdit()) setFilter(value); }}>{value}</button>)}</nav>
    <div className="actions"><button disabled={!loaded} onClick={exportCsv}>Export CSV</button>{sheetsEnabled && <button disabled={busy} onClick={async () => { setBusy(true); try { const result = await api('sheets-sync', { method: 'POST' }); setStatus(result.skipped ? 'Google Sheets is not configured yet.' : 'Synced ' + result.synced + ' orders.'); } catch (error) { setStatus(error.message); } finally { setBusy(false); } }}>{busy ? 'Syncing…' : 'Sync to Google Sheet'}</button>}<button onClick={() => { if (leaveEdit()) load(); }}>Refresh orders</button>
      <button type="button" aria-pressed={autoRefresh} onClick={() => setAutoRefresh(current => !current)}>Auto-refresh (20s)</button>
      {autoRefresh && edit && <span>Paused while editing</span>}
    </div>
    <p role="status">{loaded && status}</p>{loaded && <p>{filtered.length} orders shown</p>}
    <div className="orders">{filtered.map(order =>
      <OrderCard reconcile={reconcile} key={order.id} order={order} edit={edit?.original.id === order.id ? { ...edit, dirty } : null}
        start={start} change={change} save={save} cancel={leaveEdit} saving={saving} editing={Boolean(edit)}
        feedback={feedback[order.id]} />
    )}</div>
  </main>;
}
