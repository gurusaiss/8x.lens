import { grantWorkspaceAccess, listAllWorkspaces } from '../server/services/store.js';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@8xlens.dev';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin8x#2026';
const ADMIN_TOKEN = '8xlens-admin-session-token';

export default function handler(req, res) {
  if (req.method === 'POST' && req.body?.action === 'login') {
    const { email, password } = req.body || {};
    if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
      return res.status(200).json({ ok: true, token: ADMIN_TOKEN, email: ADMIN_EMAIL });
    }
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  if (req.headers['x-admin-token'] !== ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized admin session.' });
  }

  if (req.method === 'GET') {
    return res.status(200).json({ workspaces: listAllWorkspaces() });
  }

  if (req.method === 'POST') {
    const { workspaceId, plan, billingCycle, resetUsage } = req.body || {};
    if (!workspaceId || !plan) {
      return res.status(400).json({ error: 'workspaceId and plan are required.' });
    }
    const updated = grantWorkspaceAccess({ workspaceId, plan, billingCycle, resetUsage: Boolean(resetUsage) });
    return res.status(200).json({ ok: true, workspace: { id: workspaceId, ...updated }, workspaces: listAllWorkspaces() });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
