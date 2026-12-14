import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { analyzeRepoServer } from './services/analyzer.js';
import {
  addToShortlist,
  getSavedReport,
  getShortlist,
  getWorkspaceUsage,
  grantWorkspaceAccess,
  incrementWorkspaceUsage,
  listAllWorkspaces,
  removeFromShortlist,
  saveReport,
  upgradeWorkspacePlan,
} from './services/store.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Security headers & rate limiting
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

function getWorkspaceId(req) {
  return String(req.headers['x-workspace-id'] || 'default').slice(0, 64);
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: '8x-lens-api', timestamp: new Date().toISOString() });
});

app.get('/api/usage', (req, res) => {
  const usage = getWorkspaceUsage(getWorkspaceId(req));
  res.json(usage);
});

app.post('/api/analyze', async (req, res) => {
  const wsId = getWorkspaceId(req);
  const usage = getWorkspaceUsage(wsId);
  const hasUnlimited = usage.plan === 'unlimited' || usage.limit === -1;
  if (!hasUnlimited && usage.plan === 'free' && usage.checksUsed >= usage.limit) {
    return res.status(402).json({
      error: 'Free monthly limit (3 checks) reached. Upgrade to Startup Team ($99/mo).',
      paywallRequired: true,
      usage,
    });
  }

  const { url } = req.body || {};
  if (!url) {
    return res.status(400).json({ error: 'Missing repository URL.' });
  }

  try {
    const userToken = String(req.headers['x-github-token'] || '').trim();
    const report = await analyzeRepoServer(url, userToken);
    saveReport(report);
    const updatedUsage = incrementWorkspaceUsage(wsId);
    res.json({ report, usage: updatedUsage });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to analyze repository.' });
  }
});

app.get('/api/report/:owner/:repo', (req, res) => {
  const cached = getSavedReport(req.params.owner, req.params.repo);
  if (!cached) {
    return res.status(404).json({ error: 'Report not found.' });
  }
  res.json({ report: cached });
});

app.get('/api/shortlist', (_req, res) => {
  res.json({ shortlist: getShortlist() });
});

app.post('/api/shortlist', (req, res) => {
  const item = req.body;
  if (!item || !item.repo) {
    return res.status(400).json({ error: 'Missing repo field.' });
  }
  const shortlist = addToShortlist(item);
  res.json({ shortlist });
});

app.delete('/api/shortlist/:id', (req, res) => {
  const shortlist = removeFromShortlist(decodeURIComponent(req.params.id));
  res.json({ shortlist });
});

app.post('/api/checkout', (req, res) => {
  const wsId = getWorkspaceId(req);
  const { plan, billingCycle } = req.body || {};
  const targetPlan = plan === 'agency' ? 'agency' : plan === 'unlimited' ? 'unlimited' : 'team';
  const usage = upgradeWorkspacePlan(wsId, targetPlan, billingCycle || 'monthly');
  res.json({
    ok: true,
    mode: process.env.STRIPE_SECRET_KEY ? 'stripe-live' : 'sandbox-activated',
    usage,
  });
});

// Admin Portal Endpoints
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@8x.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin8X@1234';
const ADMIN_TOKEN = '8xlens-admin-session-token';

function requireAdmin(req, res, next) {
  if (req.headers['x-admin-token'] !== ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized admin session.' });
  }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '').trim();
  if (email === ADMIN_EMAIL.toLowerCase() && password === ADMIN_PASSWORD) {
    return res.json({ ok: true, token: ADMIN_TOKEN, email: ADMIN_EMAIL });
  }
  return res.status(401).json({ error: 'Invalid admin credentials.' });
});

app.get('/api/admin/workspaces', requireAdmin, (_req, res) => {
  res.json({ workspaces: listAllWorkspaces() });
});

app.post('/api/admin/grant', requireAdmin, (req, res) => {
  const { workspaceId, plan, billingCycle, resetUsage } = req.body || {};
  if (!workspaceId || !plan) {
    return res.status(400).json({ error: 'workspaceId and plan are required.' });
  }
  const updated = grantWorkspaceAccess({ workspaceId, plan, billingCycle, resetUsage: Boolean(resetUsage) });
  res.json({ ok: true, workspace: { id: workspaceId, ...updated }, workspaces: listAllWorkspaces() });
});

app.listen(PORT, () => {
  console.log(`8x.lens API server running on http://localhost:${PORT}`);
});
