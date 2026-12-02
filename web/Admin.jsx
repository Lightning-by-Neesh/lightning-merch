import { useCallback, useEffect, useState } from 'react';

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

function OrderCard({ order, edit, start, change, save, cancel, saving, feedback }) {
  let phone = digits(order.phone);
  if (phone.startsWith('0') && phone.length === 10) phone = '94' + phone.slice(1);
  const draft = edit?.draft;
  return <article className={'order-card' + (edit ? ' editing' : '')}>
    <header><h2>{order.order_code}</h2><strong>{money(order.total_lkr)}</strong></header>
    <div className="badges">
      {[order.payment_status, order.fulfillment_status].map(value =>
        <span className="badge" data-state={value} key={value}>{label(value)}</span>)}
    </div>
    <p>{date(order.created_at)} · Sri Lanka time</p>
    <h3>{order.customer_name}</h3>
    <p>{order.phone} · <a href={'https://wa.me/' + phone} target="_blank" rel="noreferrer">WhatsApp</a> · <a href={'tel:+' + phone}>Call</a></p>
    <p>{order.email}</p>
    <p className="address">{order.residential_address}</p>
    <ul>{order.items.map(item => <li key={item.slug + item.size}>{item.quantity}x {item.name} ({item.size})</li>)}</ul>
    {order.payment_reference && <p>Payment reference {order.payment_reference}</p>}
    {order.updated_by && <p>Last updated {date(order.updated_at)} · {order.updated_by}</p>}
    {!edit ? <button type="button" disabled={saving} onClick={() => start(order)}>Edit order</button> :
      <form className="edit-form" onSubmit={save}><fieldset disabled={saving}>
        <div className="fields">{[['payment_status', payments], ['fulfillment_status', fulfillments]].map(([key, values]) =>
          <label key={key}>{label(key)}<select value={draft[key]} onChange={event => change(key, event.target.value)}>
            {values.map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select></label>)}</div>
        <label>Payment reference<input value={draft.payment_reference} maxLength={120} onChange={event => change('payment_reference', event.target.value)} /></label>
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
  const [orders, setOrders] = useState([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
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
    if (saving || (dirty && !window.confirm('Discard unsaved order changes?'))) return false;
    setEdit(null);
    return true;
  }

  function start(order) {
    if (leaveEdit()) {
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

  async function save(event) {
    event.preventDefault();
    if (!edit || !dirty || saving) return;
    if ((changes.payment_status === 'refunded' || changes.fulfillment_status === 'cancelled' ||
      ['phone', 'email', 'residential_address'].some(key => key in changes)) &&
      !window.confirm('Save these payment, cancellation or contact changes?')) return;
    const { id, order_code: orderCode, version: expectedVersion } = edit.original;
    setSaving(true);
    try {
      const { order } = await api('orders', { method: 'PATCH', body: JSON.stringify({ orderCode, expectedVersion, ...changes }) });
      setOrders(current => current.map(item => item.id === id ? order : item));
      setEdit(null);
      setFeedback(current => ({ ...current, [id]: 'Saved' }));
      setStatus(orderCode + ' saved.');
    } catch (error) {
      setFeedback(current => ({ ...current, [id]: error.message }));
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => { api('auth').then(setUser).catch(() => {}).finally(() => setChecking(false)); }, []);
  const load = useCallback(async () => {
    try {
      const all = [];
      for (let page = 1; ; page++) {
        const data = await api('orders?limit=500&page=' + page);
        all.push(...data.orders);
        if (all.length >= data.count || data.orders.length === 0) break;
      }
      setOrders(all);
    } catch (error) { setStatus(error.message); if (error.status === 401) setUser(null); }
  }, []);
  useEffect(() => { if (user) load(); }, [user, load]);
  async function login(event) {
    event.preventDefault(); setBusy(true); setStatus('');
    const fields = new FormData(event.currentTarget);
    try { setUser(await api('auth', { method: 'POST', body: JSON.stringify(Object.fromEntries(fields)) })); }
    catch (error) { setStatus(error.message); }
    finally { setBusy(false); }
  }
  const search = q.trim().toLowerCase();
  const phoneSearch = /^[+\d().\s-]+$/.test(search) ? digits(search) : '';
  const filtered = orders.filter(order =>
    ([order.order_code, order.customer_name, order.phone, order.email].some(value => value.toLowerCase().includes(search)) ||
      (phoneSearch && digits(order.phone).includes(phoneSearch))) &&
    (filter === 'All' || label(order.payment_status) === filter.toLowerCase() || order.fulfillment_status === filter.toLowerCase()));
  function exportCsv() {
    if (!window.confirm("Export the filtered orders? This CSV contains customers’ personal data.")) return;
    const rows = [['Order Code', 'Created At', 'Customer Name', 'Phone', 'Email', 'Address', 'Items', 'Total LKR', 'Payment Status', 'Payment Reference', 'Fulfillment Status', 'Consent At'],
      ...filtered.map(order => [order.order_code, order.created_at, order.customer_name, order.phone, order.email, order.residential_address, order.items.map(item => item.quantity + 'x ' + item.name + ' (' + item.size + ')').join('; '), order.total_lkr, order.payment_status, order.payment_reference, order.fulfillment_status, order.consent_at])];
    const csv = rows.map(row => row.map(value => '"' + String(safe(value)).replaceAll('"', '""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'lightning-orders.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (checking) return <main><p>Checking session…</p></main>;
  if (!user) return <main className="login"><h1>Lightning orders</h1><form onSubmit={login}><label>Email<input name="email" type="email" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></form><p role="alert">{status}</p></main>;
  return <main>
    <header className="top"><h1>Lightning orders</h1><button onClick={async () => { if (!leaveEdit()) return; try { await api('auth', { method: 'DELETE' }); } catch (error) { setStatus(error.message); } finally { setUser(null); setOrders([]); } }}>Sign out</button></header>
    <section className="stats">{[['Total orders', orders.length], ['Pending payment', orders.filter(order => order.payment_status === 'pending_payment').length], ['Paid', orders.filter(order => order.payment_status === 'paid').length], ['Confirmed revenue', money(orders.filter(order => order.payment_status === 'paid' && order.fulfillment_status !== 'cancelled').reduce((sum, order) => sum + order.total_lkr, 0))]].map(([title, value]) => <div key={title}><span>{title}</span><strong>{value}</strong></div>)}</section>
    <label>Search orders<input type="search" placeholder="Order code, name, phone or email" value={q} onChange={event => { if (leaveEdit()) setQ(event.target.value); }} /></label>
    <nav className="filters" aria-label="Order filters">{['All', 'Pending Payment', 'Paid', 'New', 'Dispatched', 'Cancelled'].map(value => <button aria-pressed={filter === value} key={value} onClick={() => { if (filter !== value && leaveEdit()) setFilter(value); }}>{value}</button>)}</nav>
    <div className="actions"><button onClick={exportCsv}>Export CSV</button><button disabled={busy} onClick={async () => { setBusy(true); try { const result = await api('sheets-sync', { method: 'POST' }); setStatus(result.skipped ? 'Google Sheets is not configured yet.' : 'Synced ' + result.synced + ' orders.'); } catch (error) { setStatus(error.message); } finally { setBusy(false); } }}>{busy ? 'Syncing…' : 'Sync to Google Sheet'}</button><button onClick={() => { if (leaveEdit()) load(); }}>Refresh orders</button></div>
    <p role="status">{status}</p><p>{filtered.length} orders shown</p>
    <div className="orders">{filtered.map(order =>
      <OrderCard key={order.id} order={order} edit={edit?.original.id === order.id ? { ...edit, dirty } : null}
        start={start} change={change} save={save} cancel={leaveEdit} saving={saving} feedback={feedback[order.id]} />
    )}</div>
  </main>;
}
