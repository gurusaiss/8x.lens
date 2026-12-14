import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const DEFAULT_SHORTLIST = [
  {
    id: 'gurusaiss/Skill-AI',
    candidate: 'Guru Sai Sumith',
    repo: 'gurusaiss/Skill-AI',
    url: 'https://github.com/gurusaiss/Skill-AI',
    score: 92,
    cadence: '24 commits / 6 days',
    tests: '14 tests + property',
    verdict: 'strong',
    addedAt: '2026-12-11T10:00:00Z',
  },
  {
    id: 'ananya/realtime-rag',
    candidate: 'Ananya R.',
    repo: 'ananya/realtime-rag',
    url: 'https://github.com/ananya/realtime-rag',
    score: 88,
    cadence: '16 commits / 4 days',
    tests: '9 tests + CI',
    verdict: 'strong',
    addedAt: '2026-12-11T11:00:00Z',
  },
  {
    id: 'applicant/takehome-api',
    candidate: 'Marcus T.',
    repo: 'applicant/takehome-api',
    url: 'https://github.com/applicant/takehome-api',
    score: 28,
    cadence: '1 commit (3,840 lines)',
    tests: '0 tests found',
    verdict: 'risk',
    addedAt: '2026-12-11T12:00:00Z',
  },
];

function readStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(STORE_PATH)) {
      const initial = {
        workspaces: {},
        reports: {},
        shortlist: DEFAULT_SHORTLIST,
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2));
      return initial;
    }
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8'));
  } catch {
    return { workspaces: {}, reports: {}, shortlist: DEFAULT_SHORTLIST };
  }
}

function writeStore(data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2));
}

export function getWorkspaceUsage(workspaceId = 'default') {
  const store = readStore();
  const ws = store.workspaces[workspaceId] || { checksUsed: 0, plan: 'free', billingCycle: 'monthly', limit: 3 };
  return ws;
}

export function incrementWorkspaceUsage(workspaceId = 'default') {
  const store = readStore();
  const ws = store.workspaces[workspaceId] || { checksUsed: 0, plan: 'free', billingCycle: 'monthly', limit: 3 };
  ws.checksUsed += 1;
  store.workspaces[workspaceId] = ws;
  writeStore(store);
  return ws;
}

export function upgradeWorkspacePlan(workspaceId = 'default', plan = 'team', billingCycle = 'monthly') {
  const store = readStore();
  let limit = 50;
  if (plan === 'unlimited') limit = -1;
  else if (plan === 'agency') limit = billingCycle === 'yearly' ? 3000 : 250;
  else if (plan === 'team') limit = billingCycle === 'yearly' ? 600 : 50;
  else if (plan === 'free') limit = 3;

  const ws = store.workspaces[workspaceId] || { checksUsed: 0 };
  ws.plan = plan;
  ws.billingCycle = plan === 'unlimited' ? 'unlimited' : billingCycle;
  ws.limit = limit;
  ws.upgradedAt = new Date().toISOString();
  store.workspaces[workspaceId] = ws;
  writeStore(store);
  return ws;
}

export function grantWorkspaceAccess({ workspaceId, plan, billingCycle = 'monthly', resetUsage = false }) {
  const store = readStore();
  const ws = store.workspaces[workspaceId] || { checksUsed: 0 };
  if (resetUsage) ws.checksUsed = 0;
  store.workspaces[workspaceId] = ws;
  writeStore(store);
  return upgradeWorkspacePlan(workspaceId, plan, billingCycle);
}

export function listAllWorkspaces() {
  const store = readStore();
  return Object.entries(store.workspaces).map(([id, ws]) => ({ id, ...ws }));
}

export function saveReport(report) {
  const store = readStore();
  const key = `${report.owner}/${report.title}`.toLowerCase();
  store.reports[key] = { ...report, cachedAt: new Date().toISOString() };
  writeStore(store);
  return store.reports[key];
}

export function getSavedReport(owner, repo) {
  const store = readStore();
  return store.reports[`${owner}/${repo}`.toLowerCase()] || null;
}

export function getShortlist() {
  return readStore().shortlist;
}

export function addToShortlist(entry) {
  const store = readStore();
  const id = entry.id || entry.repo;
  const existingIdx = store.shortlist.findIndex((item) => item.id === id);
  const record = { ...entry, id, addedAt: new Date().toISOString() };
  if (existingIdx >= 0) {
    store.shortlist[existingIdx] = record;
  } else {
    store.shortlist.unshift(record);
  }
  writeStore(store);
  return store.shortlist;
}

export function removeFromShortlist(id) {
  const store = readStore();
  store.shortlist = store.shortlist.filter((item) => item.id !== id);
  writeStore(store);
  return store.shortlist;
}
