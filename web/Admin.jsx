import { useCallback, useEffect, useRef, useState } from 'react';
import { api, currentPrice, money, sizeList } from './shared.js';
import './admin.css';

const blankVariant = size => ({ size, active: true, price: null, salePrice: null, stock: null });
const blankProduct = () => ({
  name: '', slug: '', description: '', art: '', photos: [], palette: 'blue', active: false,
  variants: sizeList.map(blankVariant)
});
const decimal = value => value === null ? '' : (value / 100).toFixed(2);
function parseAmount(value) {
  if (!value) return null;
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) throw new Error('Use LKR amounts with up to two decimal places.');
  return Math.round(Number(value) * 100);
}

function ProductEditor({ initial, save, reload }) {
  const [product, setProduct] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const update = (field, value) => setProduct(current => ({ ...current, [field]: value }));
  function setVariant(size, value) {
    update('variants', [...product.variants.filter(variant => variant.size !== size), value]);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const fields = new FormData(event.currentTarget);
      const variants = product.variants.map(variant => {
        const stock = fields.get(variant.size + '-stock');
        return {
          ...variant,
          price: parseAmount(fields.get(variant.size + '-price')),
          salePrice: parseAmount(fields.get(variant.size + '-sale')),
          stock: stock === '' ? null : Number(stock)
        };
      });
      const saved = await save({
        ...product,
        variants,
        photos: product.photos.filter(photo => photo.src || photo.alt)
      });
      setProduct(saved);
      setNotice('Product saved.');
      setConflict(false);
    } catch (error) {
      setNotice(error.message);
      setConflict(error.status === 409 && product.id !== undefined);
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="admin-card">
    <h2>{initial.id === undefined ? 'New product' : initial.name}</h2>
    <fieldset disabled={busy}>
      <div className="field-grid">
        <label>Name<input required value={product.name} maxLength={100} onChange={event => update('name', event.target.value)} /></label>
        <label>URL slug<input required readOnly={product.id !== undefined} value={product.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*"
          onChange={event => update('slug', event.target.value)} /></label>
        <label>Sticker image URL<input required value={product.art} maxLength={500} placeholder="/products/06.png"
          onChange={event => update('art', event.target.value)} /></label>
        <label>Hover colour<select value={product.palette} onChange={event => update('palette', event.target.value)}>
          <option value="red">Lightning red</option><option value="blue">Lightning blue</option>
        </select></label>
      </div>
      <label>Description<textarea value={product.description} maxLength={2000} onChange={event => update('description', event.target.value)} /></label>
      <label className="inline-field"><input type="checkbox" checked={product.active} onChange={event => update('active', event.target.checked)} /> Visible in the storefront</label>
      <details>
        <summary>Product photos</summary>
        {product.photos.map((photo, index) => <div className="field-grid photo-field" key={index}>
          <label>Photo URL<input value={photo.src} onChange={event => update('photos', product.photos.map((item, i) =>
            i === index ? { ...item, src: event.target.value } : item))} /></label>
          <label>Photo description<input value={photo.alt} maxLength={120} onChange={event => update('photos', product.photos.map((item, i) =>
            i === index ? { ...item, alt: event.target.value } : item))} /></label>
          <button type="button" onClick={() => update('photos', product.photos.filter((_, i) => i !== index))}>Remove photo {index + 1}</button>
        </div>)}
        {product.photos.length < 5 && <button type="button" onClick={() => update('photos', [...product.photos, { src: '', alt: '' }])}>Add photo</button>}
      </details>
      <h3>Sizes, inventory and discounts</h3>
      <p>Set a lower sale price to discount a size. Clear the sale price to end the offer.</p>
      {sizeList.map(size => {
        const variant = product.variants.find(entry => entry.size === size);
        if (!variant) return <div className="inventory-row" key={size}><strong>{size}</strong>
          <button type="button" onClick={() => setVariant(size, blankVariant(size))}>Add {size}</button>
        </div>;
        return <div className="inventory-row" key={size}>
          <label className="inline-field"><input type="checkbox" aria-label={'Enable ' + size} checked={variant.active}
            onChange={event => setVariant(size, { ...variant, active: event.target.checked })} />{size}</label>
          <label>Regular price (LKR)<input name={size + '-price'} aria-label={size + ' regular price (LKR)'}
            inputMode="decimal" defaultValue={decimal(variant.price)} /></label>
          <label>Sale price (LKR)<input name={size + '-sale'} aria-label={size + ' sale price (LKR)'}
            inputMode="decimal" defaultValue={decimal(variant.salePrice)} /></label>
          <label>Stock<input name={size + '-stock'} aria-label={size + ' stock'}
            type="number" min="0" max="100000000" defaultValue={variant.stock ?? ''} /></label>
        </div>;
      })}
      <div className="admin-actions">
        <button className="admin-primary" type="submit">{busy ? 'Saving…' : 'Save product'}</button>
        {conflict && <button type="button" onClick={reload}>Reload product</button>}
        <span role="status">{notice}</span>
      </div>
    </fieldset>
  </form>;
}

function Catalog({ signedOut }) {
  const [products, setProducts] = useState(null);
  const [selected, select] = useState(null);
  const [error, setError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  async function reload() {
    try {
      const list = await api('/admin/products');
      setProducts(list);
      setSelectedProduct(list);
      setError('');
    } catch (error) {
      if (error.status === 401) signedOut();
      else setError(error.message);
    }
  }
  function setSelectedProduct(list) {
    select(id => id ?? list[0]?.id ?? 'new');
  }
  useEffect(() => {
    const controller = new AbortController();
    api('/admin/products', { signal: controller.signal }).then(list => {
      setProducts(list);
      setSelectedProduct(list);
    }).catch(error => {
      if (error.status === 401) signedOut();
      else if (error.name !== 'AbortError') setError(error.message);
    });
    return () => controller.abort();
  }, [signedOut]);

  async function save(product) {
    const newProduct = product.id === undefined;
    try {
      const saved = await api('/admin/products' + (newProduct ? '' : '/' + product.id), {
        method: newProduct ? 'POST' : 'PUT', body: product
      });
      setProducts(current => newProduct ? [...current, saved] : current.map(entry => entry.id === saved.id ? saved : entry));
      select(saved.id);
      setSaveNotice(saved.name + ' saved.');
      return saved;
    } catch (error) {
      if (error.status === 401) signedOut();
      throw error;
    }
  }

  const current = selected === 'new' ? blankProduct() : products?.find(product => product.id === selected);
  return <>
    {error && <p role="alert">{error}</p>}
    {products ? <div className="admin-layout">
      <nav aria-label="Products" className="admin-product-list">
        {products.map(product => <button key={product.id} type="button" aria-pressed={selected === product.id}
          onClick={() => select(product.id)}>{product.name}{product.active ? '' : ' · Hidden'}</button>)}
        <button type="button" aria-pressed={selected === 'new'} onClick={() => select('new')}>Add product</button>
      </nav>
      <div>{saveNotice && <p role="status">{saveNotice}</p>}
      {current && <ProductEditor key={current.id === undefined ? 'new' : current.id + ':' + current.revision}
        initial={current} save={save} reload={reload} />}</div>
    </div> : !error && <p role="status">Loading products…</p>}
  </>;
}

const statusLabels = { new: 'New', packed: 'Packed', dispatched: 'Dispatched', cancelled: 'Cancelled' };
const nextStatuses = { new: ['packed', 'cancelled'], packed: ['dispatched', 'cancelled'] };
const lineKey = () => crypto.randomUUID();

function Orders({ signedOut }) {
  const [orders, setOrders] = useState(null);
  const [variants, setVariants] = useState([]);
  const [lines, setLines] = useState(() => [lineKey()]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const requestId = useRef(null);

  function present(error) {
    if (error.status === 401) signedOut();
    else setNotice(error.message);
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api('/admin/orders', { signal: controller.signal }),
      api('/admin/products', { signal: controller.signal })
    ]).then(([initial, products]) => {
      setOrders(initial);
      setOlder(initial.length === 50);
      setVariants(products.filter(product => product.active).flatMap(product => product.variants
        .filter(variant => variant.active && currentPrice(variant) !== null)
        .map(variant => ({ ...variant, name: product.name }))));
    }).catch(error => {
      if (error.status === 401) signedOut();
      else if (error.name !== 'AbortError') setNotice(error.message);
    });
    return () => controller.abort();
  }, [signedOut]);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    const form = event.currentTarget;
    const fields = new FormData(form);
    requestId.current ||= lineKey();
    try {
      const order = await api('/admin/orders', { method: 'POST', body: {
        requestId: requestId.current,
        customer: fields.get('customer'),
        email: fields.get('email'),
        fulfillment: fields.get('fulfillment'),
        items: lines.map(line => ({
          variantId: Number(fields.get('variant-' + line)),
          quantity: Number(fields.get('quantity-' + line))
        }))
      } });
      requestId.current = null;
      setOrders(current => [order, ...(current || []).filter(item => item.id !== order.id)]);
      form.reset();
      setLines([lineKey()]);
      setNotice('Order recorded and inventory updated.');
    } catch (error) {
      if (error.status >= 400 && error.status < 500) requestId.current = null;
      present(error);
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(order, status) {
    setBusy(true);
    setNotice('');
    try {
      const updated = await api('/admin/orders/' + order.id, { method: 'PATCH', body: { status } });
      setOrders(current => current.map(entry => entry.id === order.id ? { ...entry, ...updated } : entry));
      setNotice('Order status updated.');
    } catch (error) {
      present(error);
    } finally {
      setBusy(false);
    }
  }

  async function loadOlder() {
    setBusy(true);
    try {
      const next = await api('/admin/orders?before=' + orders.at(-1).id);
      setOrders([...orders, ...next]);
      setOlder(next.length === 50);
    } catch (error) {
      present(error);
    } finally {
      setBusy(false);
    }
  }

  return <section className="orders-view">
    <p role="status">{notice}</p>
    <form className="admin-card" onSubmit={create}>
      <h2>Record a manual order</h2>
      <p>Use this for orders agreed with customers directly. Saving an order reserves stock at the current price.</p>
      <fieldset disabled={busy || !orders || !variants.length}>
        <div className="field-grid">
          <label>Customer name<input name="customer" required maxLength={120} /></label>
          <label>Email<input name="email" type="email" maxLength={254} /></label>
        </div>
        <label>Delivery address or fulfillment notes<textarea name="fulfillment" maxLength={1500} /></label>
        {lines.map((line, index) => <div className="order-entry" key={line}>
          <label>Item<select name={'variant-' + line} required defaultValue="">
            <option value="" disabled>Choose a size</option>
            {variants.map(variant => <option key={variant.id} value={variant.id}>
              {variant.name} / {variant.size} · {money(currentPrice(variant))}
            </option>)}
          </select></label>
          <label>Quantity<input name={'quantity-' + line} type="number" min="1" max="99" defaultValue="1" required /></label>
          {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter(key => key !== line))}>Remove item {index + 1}</button>}
        </div>)}
        <div className="admin-actions">
          <button className="admin-primary" type="submit">Record order</button>
          {lines.length < 50 && <button type="button" onClick={() => setLines([...lines, lineKey()])}>Add line</button>}
        </div>
      </fieldset>
      {orders && !variants.length && <p>Set prices and enable sizes in Products to start recording orders.</p>}
    </form>
    <h2>Orders</h2>
    {orders ? orders.length ? <ul className="orders-list">{orders.map(order => <li className="admin-card" key={order.id}>
      <h3>#{order.id} · {order.customer}</h3>
      <p>{statusLabels[order.status]} · {new Date(order.createdAt).toLocaleDateString('en-LK')}</p>
      <p>{order.email}</p>
      {order.fulfillment && <p className="fulfillment">{order.fulfillment}</p>}
      <ul>{order.items.map(item => <li key={item.name + ':' + item.size}>{item.quantity} × {item.name} / {item.size} · {money(item.unitPrice)}</li>)}</ul>
      <p>Total {money(order.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0))}</p>
      <div className="admin-actions">{nextStatuses[order.status]?.map(status => <button key={status} disabled={busy}
        type="button" onClick={() => {
          if (status === 'cancelled' && !window.confirm('Cancel this order and return the items to stock?')) return;
          changeStatus(order, status);
        }}>{status === 'cancelled' ? 'Cancel order' : 'Mark ' + status}</button>)}</div>
    </li>)}</ul> : <p>No orders recorded.</p> : <p role="status">Loading orders…</p>}
    {older && <button type="button" disabled={busy} onClick={loadOlder}>Load older orders</button>}
  </section>;
}

function SignIn({ onSignIn }) {
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function login(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      onSignIn(await api('/session', { method: 'POST', body: { email: data.get('email'), password: data.get('password') } }));
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <form className="admin-card admin-signin" onSubmit={login}>
    <h1>Lightning admin</h1>
    <label>Email<input name="email" type="email" autoComplete="username" required /></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    <button className="admin-primary" disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button>
    {notice && <p role="alert">{notice}</p>}
  </form>;
}

export default function Admin() {
  const [staff, setStaff] = useState(undefined);
  const [screen, setScreen] = useState('products');
  const [error, setError] = useState('');
  const signedOut = useCallback(() => setStaff(null), []);
  useEffect(() => {
    const controller = new AbortController();
    api('/admin/session', { signal: controller.signal }).then(setStaff).catch(error => {
      if (error.name === 'AbortError') return;
      setStaff(null);
      if (error.status !== 401) setError(error.message);
    });
    return () => controller.abort();
  }, []);

  async function signOut() {
    try {
      await api('/admin/session', { method: 'DELETE' });
      setStaff(null);
    } catch (error) {
      if (error.status === 401) setStaff(null);
      else setError(error.message);
    }
  }

  return <main className="admin">
    {error && <p role="alert">{error}</p>}
    {staff === undefined ? <p role="status">Checking session…</p> : staff ? <>
      <header className="admin-header">
        <div><h1>Lightning admin</h1><p>{staff.email}</p></div>
        <div className="admin-actions"><a href="/">View storefront</a><button type="button" onClick={signOut}>Sign out</button></div>
      </header>
      <nav className="admin-tabs" aria-label="Admin sections">
        <button type="button" aria-pressed={screen === 'products'} onClick={() => setScreen('products')}>Products</button>
        <button type="button" aria-pressed={screen === 'orders'} onClick={() => setScreen('orders')}>Orders</button>
      </nav>
      {screen === 'products' ? <Catalog signedOut={signedOut} /> : <Orders signedOut={signedOut} />}
    </> : <SignIn onSignIn={setStaff} />}
  </main>;
}
