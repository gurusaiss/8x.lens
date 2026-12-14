import { grantWorkspaceAccess, listAllWorkspaces } from '../server/services/store.js';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@8x.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin8X@1234';
const ADMIN_TOKEN = '8xlens-admin-session-token';

export default function handler(req, res) {
  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch {
      body = {};
    }
  }

  const isLogin = req.method === 'POST' && (body.action === 'login' || (req.url || '').includes('/login'));
  if (isLogin) {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    if (email === ADMIN_EMAIL.toLowerCase() && password === ADMIN_PASSWORD) {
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
    const { workspaceId, plan, billingCycle, resetUsage } = body;
    if (!workspaceId || !plan) {
      return res.status(400).json({ error: 'workspaceId and plan are required.' });
    }
    const updated = grantWorkspaceAccess({ workspaceId, plan, billingCycle, resetUsage: Boolean(resetUsage) });
    return res.status(200).json({ ok: true, workspace: { id: workspaceId, ...updated }, workspaces: listAllWorkspaces() });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
