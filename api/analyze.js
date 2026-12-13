import { analyzeRepoServer } from '../server/services/analyzer.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { url } = req.body || {};
  if (!url) {
    return res.status(400).json({ error: 'Missing repository URL.' });
  }
  try {
    const userToken = String(req.headers['x-github-token'] || '').trim();
    const report = await analyzeRepoServer(url, userToken);
    return res.status(200).json({
      report,
      usage: { checksUsed: 1, plan: 'free', limit: 3 },
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to analyze repository.' });
  }
}
