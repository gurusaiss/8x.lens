import { generateGroundedInsights } from './llm.js';

export function parseGitHubRepoUrl(raw) {
  const cleaned = (raw || '').trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const match = cleaned.match(/(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  if (!match) return null;
  return { owner: match[1], repo: match[2], url: `https://github.com/${match[1]}/${match[2]}` };
}

export function computeOwnershipScore({ commitsCount, uniqueDaysCount, testFilesCount, ciDetected, filesCount, hasReadme }) {
  const commitScore = Math.min(40, commitsCount * 2 + uniqueDaysCount * 4);
  const testScore = Math.min(35, testFilesCount * 8 + (ciDetected ? 12 : 0));
  const structureScore = Math.min(25, (filesCount >= 8 ? 15 : filesCount * 2) + (hasReadme ? 10 : 0));
  return Math.min(98, Math.max(15, commitScore + testScore + structureScore));
}

function buildSparkline(commits) {
  if (!commits.length) return [10, 10, 10, 10, 10, 10, 10, 10];
  const buckets = new Array(8).fill(0);
  const chronological = [...commits].reverse();
  chronological.forEach((_, idx) => {
    const b = Math.min(7, Math.floor((idx / chronological.length) * 8));
    buckets[b] += 1;
  });
  const maxVal = Math.max(...buckets, 1);
  return buckets.map((v) => Math.max(8, Math.round((v / maxVal) * 95)));
}

export async function analyzeRepoServer(inputUrl, userToken = '') {
  const parsed = parseGitHubRepoUrl(inputUrl);
  if (!parsed) {
    throw new Error('Invalid GitHub repository URL. Example: https://github.com/owner/repo');
  }

  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': '8x-lens-server' };
  const token = (userToken || process.env.GITHUB_TOKEN || '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers });
  if (!repoRes.ok) {
    if (repoRes.status === 404) throw new Error(`Repository ${parsed.owner}/${parsed.repo} not found or private.`);
    throw new Error(`GitHub API error (${repoRes.status}).`);
  }
  const repoMeta = await repoRes.json();

  const [commitsRes, treeRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=50`, { headers }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${repoMeta.default_branch || 'main'}?recursive=1`, { headers }),
  ]);

  const commits = commitsRes.ok ? await commitsRes.json() : [];
  const treeJson = treeRes.ok ? await treeRes.json() : { tree: [] };
  const files = (treeJson.tree || []).filter((t) => t.type === 'blob').map((t) => t.path);

  const uniqueDays = new Set(commits.map((c) => (c.commit?.author?.date || '').slice(0, 10)).filter(Boolean));
  const testFiles = files.filter((f) => /(test|spec|__tests__|pytest)/i.test(f));
  const ciDetected = files.some((f) => f.startsWith('.github/workflows/'));
  const hasReadme = files.some((f) => /^readme/i.test(f));

  const score = computeOwnershipScore({
    commitsCount: commits.length,
    uniqueDaysCount: uniqueDays.size || 1,
    testFilesCount: testFiles.length,
    ciDetected,
    filesCount: files.length,
    hasReadme,
  });

  const verdict = score >= 70 ? 'strong' : score >= 45 ? 'medium' : 'risk';
  const badge =
    verdict === 'strong'
      ? 'HIGH OWNERSHIP SIGNAL'
      : verdict === 'medium'
      ? 'MODERATE OWNERSHIP SIGNAL'
      : 'LOW OWNERSHIP / 1-SHOT RISK';

  const keyFiles = files
    .filter((f) => /\.(js|ts|jsx|tsx|py|go|rs|java)$/i.test(f) && !f.includes('node_modules'))
    .slice(0, 6);

  const commitMessages = commits.map((c) => (c.commit?.message || '').split('\n')[0]).filter(Boolean);
  const lang = repoMeta.language || 'TypeScript / Python';

  const aiInsights = await generateGroundedInsights({
    repoName: repoMeta.name,
    language: lang,
    description: repoMeta.description,
    keyFiles,
    commitMessages,
    testFiles,
  });

  return {
    id: `${parsed.owner}-${parsed.repo}`,
    title: repoMeta.name,
    owner: parsed.owner,
    url: parsed.url,
    isLiveApi: true,
    aiEngine: aiInsights.engine,
    badge,
    verdict,
    score,
    summary: aiInsights.summary,
    commitsCount: commits.length,
    activeDays: uniqueDays.size || 1,
    cadenceLabel: `${commits.length} commits across ${uniqueDays.size || 1} day(s)`,
    testsCount: testFiles.length,
    ciDetected,
    testsLabel: `${testFiles.length} test file(s)${ciDetected ? ' + GitHub Actions CI' : ''}`,
    sparkline: buildSparkline(commits),
    cadenceNote:
      uniqueDays.size >= 3
        ? `Commits span ${uniqueDays.size} distinct days—consistent with iterative debugging and incremental delivery.`
        : `All ${commits.length} commit(s) landed in ${uniqueDays.size || 1} day(s)—recommend probing ownership in interview.`,
    languages: [lang, ...(ciDetected ? ['GitHub CI'] : []), ...(testFiles.length ? ['Tested'] : [])],
    keyFiles: keyFiles.slice(0, 4),
    recentCommits: commits.slice(0, 5).map((c) => ({
      msg: (c.commit?.message || '').split('\n')[0].slice(0, 72),
      date: (c.commit?.author?.date || '').slice(0, 10),
    })),
    questions: aiInsights.questions,
  };
}
