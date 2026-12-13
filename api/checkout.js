import { upgradeWorkspacePlan } from '../server/services/store.js';

export default function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const wsId = String(req.headers['x-workspace-id'] || 'default').slice(0, 64);
  const { plan } = req.body || {};
  const targetPlan = plan === 'agency' ? 'agency' : 'team';
  const usage = upgradeWorkspacePlan(wsId, targetPlan);
  return res.status(200).json({
    ok: true,
    mode: process.env.STRIPE_SECRET_KEY ? 'stripe-live' : 'sandbox-activated',
    usage,
  });
}
