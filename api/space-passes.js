export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method === 'GET') return response.status(200).json({ available: false });
  if (request.method === 'POST') {
    return response.status(410).json({ error: 'Use the registration link listed for your event on Spaces.' });
  }
  response.setHeader('Allow', 'GET, POST');
  return response.status(405).end();
}
