export default function handler(_req, res) {
  res.status(200).json({ status: 'ok', service: '8x-lens-vercel-api', timestamp: new Date().toISOString() });
}
