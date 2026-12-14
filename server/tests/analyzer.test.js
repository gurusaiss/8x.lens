import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOwnershipScore, parseGitHubRepoUrl, parseLastPageFromLinkHeader } from '../services/analyzer.js';
import { generateGroundedInsights } from '../services/llm.js';
import {
  addToShortlist,
  getShortlist,
  getWorkspaceUsage,
  grantWorkspaceAccess,
  incrementWorkspaceUsage,
  listAllWorkspaces,
  removeFromShortlist,
  upgradeWorkspacePlan,
} from '../services/store.js';

test('parseGitHubRepoUrl handles standard, .git, and shorthand URLs', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/gurusaiss/Skill-AI'), {
    owner: 'gurusaiss',
    repo: 'Skill-AI',
    url: 'https://github.com/gurusaiss/Skill-AI',
  });
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/vercel/next.js.git/'), {
    owner: 'vercel',
    repo: 'next.js',
    url: 'https://github.com/vercel/next.js',
  });
  assert.equal(parseGitHubRepoUrl('not-a-repo'), null);
});

test('computeOwnershipScore separates iterative tested repos from 1-shot dumps', () => {
  const strong = computeOwnershipScore({
    commitsCount: 24,
    uniqueDaysCount: 6,
    testFilesCount: 5,
    ciDetected: true,
    filesCount: 20,
    hasReadme: true,
  });
  const dump = computeOwnershipScore({
    commitsCount: 1,
    uniqueDaysCount: 1,
    testFilesCount: 0,
    ciDetected: false,
    filesCount: 4,
    hasReadme: false,
  });
  assert.ok(strong >= 85, `Expected strong >= 85, got ${strong}`);
  assert.ok(dump <= 35, `Expected dump <= 35, got ${dump}`);
});

test('generateGroundedInsights returns 3 repo-specific questions in deterministic mode', async () => {
  const prevGroq = process.env.GROQ_API_KEY;
  const prevGem = process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const out = await generateGroundedInsights({
    repoName: 'Skill-AI',
    language: 'JavaScript',
    description: 'Agent swarm platform',
    keyFiles: ['server/agent/Evaluator.js', 'server/index.js'],
    commitMessages: ['Add bounds check'],
    testFiles: ['server/agent/Evaluator.test.js'],
  });

  assert.equal(out.engine, 'deterministic-rubric');
  assert.equal(out.questions.length, 3);
  assert.ok(out.questions[0].includes('Evaluator.js'));

  if (prevGroq) process.env.GROQ_API_KEY = prevGroq;
  if (prevGem) process.env.GEMINI_API_KEY = prevGem;
});

test('workspace usage, upgrade, and shortlist persistence work cleanly', () => {
  const wsId = `test_ws_${Date.now()}`;
  const u0 = getWorkspaceUsage(wsId);
  assert.equal(u0.checksUsed, 0);
  assert.equal(u0.plan, 'free');

  const u1 = incrementWorkspaceUsage(wsId);
  assert.equal(u1.checksUsed, 1);

  const up = upgradeWorkspacePlan(wsId, 'team');
  assert.equal(up.plan, 'team');
  assert.equal(up.limit, 50);

  const testId = `test-owner/test-repo-${Date.now()}`;
  addToShortlist({ id: testId, candidate: 'Test Builder', repo: testId, score: 90, cadence: '10 commits', tests: '5 tests' });
  assert.ok(getShortlist().some((x) => x.id === testId));
  removeFromShortlist(testId);
  assert.ok(!getShortlist().some((x) => x.id === testId));
});

test('admin grantWorkspaceAccess supports monthly, yearly, and unlimited plans', () => {
  const wsId = `admin_ws_${Date.now()}`;
  const yr = grantWorkspaceAccess({ workspaceId: wsId, plan: 'team', billingCycle: 'yearly', resetUsage: true });
  assert.equal(yr.plan, 'team');
  assert.equal(yr.billingCycle, 'yearly');
  assert.equal(yr.limit, 600);

  const unl = grantWorkspaceAccess({ workspaceId: wsId, plan: 'unlimited', billingCycle: 'unlimited', resetUsage: false });
  assert.equal(unl.plan, 'unlimited');
  assert.equal(unl.limit, -1);
  assert.ok(listAllWorkspaces().some((w) => w.id === wsId));
});

test('parseLastPageFromLinkHeader extracts total commit count from GitHub Link header', () => {
  const header = '<https://api.github.com/repositories/237159/commits?per_page=1&page=6186>; rel="last"';
  assert.equal(parseLastPageFromLinkHeader(header), 6186);
  assert.equal(parseLastPageFromLinkHeader(null), null);
  assert.equal(parseLastPageFromLinkHeader('<https://api.github.com/x>; rel="next"'), null);
});
