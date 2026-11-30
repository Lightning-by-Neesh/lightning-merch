import { transaction } from './db.js';

export const sizes = ['XS', 'S', 'M', 'L', 'XL'];

export function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

const catalogSql = `
  SELECT p.id, p.slug, p.name, p.description, p.art, p.photos, p.palette, p.active, p.revision,
    COALESCE(jsonb_agg(jsonb_build_object(
      'id', v.id, 'size', v.size, 'price', v.price, 'salePrice', v.sale_price,
      'stock', CASE WHEN $1 THEN v.stock WHEN v.stock IS NULL THEN NULL ELSE LEAST(v.stock, 99) END,
      'active', v.active
    ) ORDER BY array_position(ARRAY['XS','S','M','L','XL'], v.size))
    FILTER (WHERE v.id IS NOT NULL), '[]') AS variants
  FROM products p LEFT JOIN variants v ON v.product_id = p.id AND ($1 OR v.active)
  WHERE ($1 OR p.active) AND ($2::int IS NULL OR p.id = $2)
  GROUP BY p.id ORDER BY CASE p.id WHEN 5 THEN -2 WHEN 0 THEN -1 ELSE p.id END
`;

export function textField(value, max, label, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw invalid(`Enter a valid ${label}.`);
  }
  return value.trim();
}

function imageUrl(value) {
  const src = textField(value, 500, 'image URL');
  if (/^\/(?:assets|products)\/[a-zA-Z0-9._-]+$/.test(src)) return src;
  try {
    const url = new URL(src);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch { /* Fall through to validation. */ }
  throw invalid('Enter a local product image path or an HTTPS image URL.');
}

function nullableAmount(value, max, label, min = 0) {
  if (value !== null && (!Number.isInteger(value) || value < min || value > max)) {
    throw invalid(`Enter a valid ${label}.`);
  }
  return value;
}

function validateProduct(input) {
  const { slug, palette, active, revision, variants, photos } = input || {};
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60 || slug === 'cart' ||
      !['red', 'blue'].includes(palette) || typeof active !== 'boolean' ||
      !Array.isArray(variants) || variants.length > sizes.length || !Array.isArray(photos) || photos.length > 5) {
    throw invalid('Check the product URL, theme, sizes and photos.');
  }
  const used = new Set();
  return {
    slug, palette, active, revision,
    name: textField(input.name, 100, 'product name'),
    description: textField(input.description, 2000, 'description', false),
    art: imageUrl(input.art),
    photos: photos.map(photo => ({ src: imageUrl(photo?.src), alt: textField(photo?.alt, 120, 'photo description') })),
    variants: variants.map(variant => {
      const { size, active } = variant || {};
      if (!sizes.includes(size) || used.has(size) || typeof active !== 'boolean') throw invalid('Use each valid size once.');
      used.add(size);
      const price = nullableAmount(variant.price, 100000000, 'price', 1);
      const salePrice = nullableAmount(variant.salePrice, 100000000, 'sale price', 1);
      const stock = nullableAmount(variant.stock, 100000000, 'stock count');
      if (salePrice !== null && (price === null || salePrice >= price)) throw invalid('A sale price must be lower than the regular price.');
      return { size, active, price, salePrice, stock };
    })
  };
}

export function catalogRoutes(app, pool) {
  app.get('/api/catalog', async (_request, response) => {
    const { rows } = await pool.query(catalogSql, [false, null]);
    response.json(rows.map(({ revision, active, variants, ...product }) => ({
      ...product,
      variants: variants.map(({ id, active, ...variant }) => variant)
    })));
  });
  app.get('/api/admin/products', async (_request, response) => {
    response.json((await pool.query(catalogSql, [true, null])).rows);
  });

  async function save(request, response) {
    const product = validateProduct(request.body);
    const id = request.params.id === undefined ? null : Number(request.params.id);
    if (id !== null && (!Number.isInteger(id) || id < 0 || id > 2147483647 || !Number.isInteger(product.revision))) {
      throw invalid('Invalid product or revision.');
    }
    const result = await transaction(pool, async db => {
      const values = [product.slug, product.name, product.description, product.art,
        JSON.stringify(product.photos), product.palette, product.active];
      const { rows: [saved] } = id === null
        ? await db.query(`
          INSERT INTO products (slug, name, description, art, photos, palette, active)
          VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
        `, values)
        : await db.query(`
          UPDATE products SET name=$2, description=$3, art=$4, photos=$5,
            palette=$6, active=$7, revision=revision+1 WHERE id=$8 AND revision=$9 AND slug=$1 RETURNING id
        `, [...values, id, product.revision]);
      if (!saved) throw invalid('This product changed. Reload it before editing again.', 409);
      await db.query('UPDATE variants SET active=false WHERE product_id=$1 AND NOT (size = ANY($2))',
        [saved.id, product.variants.map(variant => variant.size)]);
      for (const variant of product.variants) {
        await db.query(`
          INSERT INTO variants (product_id, size, price, sale_price, stock, active)
          VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (product_id,size) DO UPDATE SET price=excluded.price, sale_price=excluded.sale_price,
            stock=excluded.stock, active=excluded.active
        `, [saved.id, variant.size, variant.price, variant.salePrice, variant.stock, variant.active]);
      }
      return (await db.query(catalogSql, [true, saved.id])).rows[0];
    });
    response.status(id === null ? 201 : 200).json(result);
  }
  app.post('/api/admin/products', save);
  app.put('/api/admin/products/:id', save);
}
