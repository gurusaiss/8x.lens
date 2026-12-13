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
  incrementWorkspaceUsage,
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
  if (usage.plan === 'free' && usage.checksUsed >= usage.limit) {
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
  const { plan } = req.body || {};
  const targetPlan = plan === 'agency' ? 'agency' : 'team';
  const usage = upgradeWorkspacePlan(wsId, targetPlan);
  res.json({
    ok: true,
    mode: process.env.STRIPE_SECRET_KEY ? 'stripe-live' : 'sandbox-activated',
    usage,
  });
});

app.listen(PORT, () => {
  console.log(`8x.lens API server running on http://localhost:${PORT}`);
});
