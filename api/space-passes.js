import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { paceGroups, spaces } from '../lib/spaces.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let client;

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (request.method === 'GET') {
    if (!url || !key) return response.status(200).json({ available: false });
    try {
      client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const { error } = await client.from('space_passes').select('id', { head: true }).limit(1);
      return response.status(200).json({ available: !error });
    } catch {
      return response.status(200).json({ available: false });
    }
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'Use POST to reserve a space pass.' });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
    return response.status(415).json({ error: 'Send the reservation as JSON.' });
  }

  let payload;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of request) {
      length += Buffer.byteLength(chunk);
      if (length > 2048) return response.status(413).json({ error: 'The reservation is too long.' });
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return response.status(400).json({ error: 'The reservation details could not be read.' });
  }

  const space = spaces.find(entry => entry.id === payload?.spaceId);
  const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
  const pace = payload?.pace;
  const requestId = payload?.requestId;
  if (!space || !paceGroups.some(([value]) => value === pace) || payload?.consentGiven !== true ||
      payload.company !== '' || typeof requestId !== 'string' || !uuidPattern.test(requestId) ||
      name.length < 2 || name.length > 120 || /[\p{Cc}]/u.test(name)) {
    return response.status(400).json({ error: 'Enter your name, select a pace pack and confirm your consent.' });
  }

  if (!url || !key) return response.status(503).json({ error: 'Space passes are temporarily unavailable.' });

  const forwarded = request.headers['x-vercel-forwarded-for'] || request.headers['x-forwarded-for'] || request.socket?.remoteAddress || '';
  const ip = String(forwarded).split(',')[0].trim();
  if (!isIP(ip)) return response.status(400).json({ error: 'We could not verify your connection. Please try again.' });

  try {
    client ||= createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: existing, error: lookupError } = await client.from('space_passes')
      .select('space_id,runner_name,pace,pass_code').eq('request_id', requestId).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) {
      if (existing.space_id !== space.id || existing.runner_name !== name || existing.pace !== pace) {
        return response.status(409).json({ error: 'This pass was already submitted with different details.' });
      }
      return response.status(200).json({ passCode: existing.pass_code });
    }
    if (Date.parse(space.startsAt) <= Date.now()) {
      return response.status(409).json({ error: 'Reservations have closed for this space.' });
    }

    const ipHash = createHmac('sha256', key).update('space-pass:' + ip).digest('hex');
    const { data: retryAfter, error: limitError } = await client.rpc('check_order_rate_limit_v2', { p_ip_hash: ipHash });
    if (limitError || !Number.isInteger(retryAfter)) throw limitError || new Error('Invalid rate limit response');
    if (retryAfter > 0) {
      response.setHeader('Retry-After', String(retryAfter));
      return response.status(429).json({ error: 'Too many reservations. Please try again in a few minutes.' });
    }

    const { data: passCode, error } = await client.rpc('reserve_space_pass', {
      p_request_id: requestId, p_space_id: space.id, p_starts_at: space.startsAt, p_runner_name: name, p_pace: pace
    });
    if (error?.code === '23505') return response.status(409).json({ error: 'This pass was already submitted with different details.' });
    if (error?.code === 'P0002') return response.status(409).json({ error: 'Reservations have closed for this space.' });
    if (error || typeof passCode !== 'string') throw error || new Error('Missing pass code');
    return response.status(200).json({ passCode });
  } catch (error) {
    console.error('Space pass persistence failed', error.code || 'UNKNOWN');
    return response.status(500).json({ error: 'We could not confirm your pass. Please try again.' });
  }
}

export const config = { api: { bodyParser: false } };
