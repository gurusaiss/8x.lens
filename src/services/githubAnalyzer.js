/**
 * Stage 2: Live GitHub REST API Ownership & Signal Analyzer
 * Works 100% free via api.github.com (5,000 req/hr with optional token, 60 req/hr unauthenticated).
 * Falls back cleanly to deterministic heuristics + instant presets if rate-limited or offline.
 */

export const PRESET_REPORTS = {
  real: {
    id: 'skill-ai',
    title: 'Skill-AI',
    owner: 'gurusaiss',
    url: 'https://github.com/gurusaiss/Skill-AI',
    isLiveApi: false,
    badge: 'HIGH OWNERSHIP SIGNAL',
    verdict: 'strong',
    score: 92,
    summary: 'Multi-tenant 5-agent AI platform routing fast reasoning to Groq LLaMA 3.3 and structured generation to Gemini 2.0 Flash via live SSE streaming.',
    commitsCount: 24,
    activeDays: 6,
    cadenceLabel: '24 commits across 6 days • Iterative diffs',
    testsCount: 14,
    ciDetected: true,
    testsLabel: '14 test files + property tests',
    sparkline: [22, 38, 55, 42, 70, 88, 60, 48],
    cadenceNote: 'Steady multi-day progression across backend services, agent evaluator, and test files—strong indicator of genuine author ownership.',
    languages: ['JavaScript', 'React 18', 'Node.js', 'PostgreSQL', 'SSE'],
    keyFiles: ['server/agent/Evaluator.js', 'server/agent/Evaluator.property.test.js', 'server/index.js'],
    recentCommits: [
      { msg: 'Add property-based bounds & fallback tests for Evaluator', date: 'Day 6' },
      { msg: 'Stream 5-agent reasoning over SSE event bus', date: 'Day 4' },
      { msg: 'Split Groq fast reasoning vs Gemini structured path', date: 'Day 2' },
    ],
    questions: [
      'In server/agent/Evaluator.js, why did you add a <5-word pre-check and deterministic fallback instead of trusting raw LLM JSON?',
      'How did splitting fast reasoning (Groq) from structured output (Gemini) affect your SSE latency and failure recovery?',
      'Walk through an edge case caught by Evaluator.property.test.js during development.',
    ],
  },
  dump: {
    id: 'takehome-api',
    title: 'takehome-api',
    owner: 'applicant',
    url: 'https://github.com/applicant/takehome-api',
    isLiveApi: false,
    badge: 'LOW OWNERSHIP / 1-SHOT DUMP',
    verdict: 'risk',
    score: 28,
    summary: 'Standard REST API boilerplate with unused helper exports, mismatched README claims, and a single bulk commit.',
    commitsCount: 1,
    activeDays: 1,
    cadenceLabel: '1 commit • 3,840 lines pushed at once',
    testsCount: 0,
    ciDetected: false,
    testsLabel: '0 test files • No CI workflow',
    sparkline: [4, 4, 4, 4, 4, 4, 4, 98],
    cadenceNote: 'Entire codebase appeared in a single bulk commit with zero bug-fix iterations—high probability of unreviewed AI boilerplate.',
    languages: ['JavaScript', 'Express', 'MongoDB'],
    keyFiles: ['app.js', 'src/middleware/index.js', 'routes/orders.js'],
    recentCommits: [
      { msg: 'Initial commit', date: '12 mins before deadline' },
    ],
    questions: [
      'Why are there 3 unused middleware exports in src/middleware/index.js that are never mounted in app.js?',
      'Your README mentions Redis rate-limiting, but package.json has no Redis client—how is rate-limiting implemented?',
      'If traffic spikes 10x, which query in routes/orders.js bottlenecks first?',
    ],
  },
};

export function parseGitHubRepoUrl(raw) {
  const cleaned = (raw || '').trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const match = cleaned.match(/(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  if (!match) return null;
  return { owner: match[1], repo: match[2], url: `https://github.com/${match[1]}/${match[2]}` };
}

function parseLastPageFromLinkHeader(linkHeader) {
  if (!linkHeader) return null;
  const m = linkHeader.match(/[?&]page=(\d+)>;\s*rel="last"/i);
  return m ? parseInt(m[1], 10) : null;
}

function buildSparkline(commits) {
  if (!commits.length) return [10, 10, 10, 10, 10, 10, 10, 10];
  const times = commits
    .map((c) => new Date(c.commit?.author?.date || '').getTime())
    .filter((t) => Number.isFinite(t));
  if (!times.length) return [10, 10, 10, 10, 10, 10, 10, 10];

  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const span = maxT - minT;
  const buckets = new Array(8).fill(0);

  if (span < 60 * 60 * 1000) {
    buckets[7] = times.length;
  } else {
    times.forEach((t) => {
      const b = Math.min(7, Math.floor(((t - minT) / span) * 8));
      buckets[b] += 1;
    });
  }

  const maxVal = Math.max(...buckets, 1);
  return buckets.map((v) => (v === 0 ? 6 : Math.max(12, Math.round((v / maxVal) * 95))));
}

export async function analyzeGitHubRepo(inputUrl, userToken = '') {
  const parsed = parseGitHubRepoUrl(inputUrl);
  if (!parsed) {
    throw new Error('Enter a valid GitHub repository URL (e.g. https://github.com/owner/repo).');
  }

  const headers = { Accept: 'application/vnd.github+json' };
  const token = (userToken || import.meta.env?.VITE_GITHUB_TOKEN || '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const repoRes = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers });
  if (!repoRes.ok) {
    if (repoRes.status === 404) throw new Error(`Repository ${parsed.owner}/${parsed.repo} not found or private.`);
    throw new Error(`GitHub API returned ${repoRes.status}. Try a sample preset or add VITE_GITHUB_TOKEN.`);
  }
  const repoMeta = await repoRes.json();

  const [commitsRes, countRes, treeRes, langsRes, contribRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=50`, { headers }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=1`, { headers }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${repoMeta.default_branch || 'main'}?recursive=1`, { headers }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/languages`, { headers }),
    fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contributors?per_page=5`, { headers }),
  ]);

  const commits = commitsRes.ok ? await commitsRes.json() : [];
  const totalCommits = parseLastPageFromLinkHeader(countRes.headers?.get?.('link')) || commits.length;
  const treeJson = treeRes.ok ? await treeRes.json() : { tree: [] };
  const langsJson = langsRes.ok ? await langsRes.json() : {};
  const contribJson = contribRes.ok ? await contribRes.json() : [];
  const files = (treeJson.tree || []).filter(t => t.type === 'blob').map(t => t.path);

  const uniqueDays = new Set(
    commits.map(c => (c.commit?.author?.date || '').slice(0, 10)).filter(Boolean)
  );
  const testFiles = files.filter(f => /(test|spec|__tests__|pytest)/i.test(f));
  const ciDetected = files.some(f => f.startsWith('.github/workflows/'));
  const hasReadme = files.some(f => /^readme/i.test(f));

  // Deterministic Ownership Rubric (0-100)
  const commitScore = Math.min(40, commits.length * 2 + uniqueDays.size * 4);
  const testScore = Math.min(35, testFiles.length * 8 + (ciDetected ? 12 : 0));
  const structureScore = Math.min(25, (files.length >= 8 ? 15 : files.length * 2) + (hasReadme ? 10 : 0));
  const score = Math.min(98, Math.max(15, commitScore + testScore + structureScore));

  const verdict = score >= 70 ? 'strong' : score >= 45 ? 'medium' : 'risk';
  const badge =
    verdict === 'strong'
      ? 'HIGH OWNERSHIP SIGNAL'
      : verdict === 'medium'
      ? 'MODERATE OWNERSHIP SIGNAL'
      : 'LOW OWNERSHIP / 1-SHOT RISK';

  const keyFiles = files
    .filter(
      f =>
        /\.(js|ts|jsx|tsx|py|go|rs|java)$/i.test(f) &&
        !f.includes('node_modules') &&
        !/(config|setup|eslint|prettier)\./i.test(f)
    )
    .sort((a, b) => {
      const aCore = /(src|server|api|app|lib|agent|services)\//i.test(a) ? 0 : 1;
      const bCore = /(src|server|api|app|lib|agent|services)\//i.test(b) ? 0 : 1;
      return aCore - bCore;
    })
    .slice(0, 4);

  const langList = Object.keys(langsJson);
  const lang = repoMeta.language || langList[0] || 'Code';
  const topFile = keyFiles[0] || 'the core entry module';
  const secondFile = keyFiles[1] || 'the API/service layer';
  const lastCommitMsg = commits[0]?.commit?.message?.split('\n')[0] || 'latest changes';

  const questions = [
    `In ${topFile}, what architectural trade-off did you make, and what breaks first at 10x scale?`,
    `Your latest commit ("${lastCommitMsg.slice(0, 55)}") modified ${parsed.repo}—how did you verify it didn't introduce regressions?`,
    testFiles.length
      ? `Looking at ${testFiles[0]}, what real-world failure mode were you trying to catch, and what's still untested?`
      : `There are no automated tests detected in ${parsed.repo}—how would you test ${secondFile} deterministically?`,
  ];

  return {
    id: `${parsed.owner}-${parsed.repo}`,
    title: repoMeta.name,
    owner: parsed.owner,
    url: parsed.url,
    isLiveApi: true,
    badge,
    verdict,
    score,
    stars: repoMeta.stargazers_count || 0,
    forks: repoMeta.forks_count || 0,
    filesCount: files.length,
    contributors: Array.isArray(contribJson)
      ? contribJson.slice(0, 4).map(u => ({ login: u.login, contributions: u.contributions }))
      : [],
    summary: repoMeta.description || `${lang} repository with ${files.length} indexed files and ${commits.length} analyzed commits.`,
    commitsCount: totalCommits,
    activeDays: uniqueDays.size || 1,
    cadenceLabel: `${totalCommits.toLocaleString()} total commits (${uniqueDays.size || 1} recent active days)`,
    testsCount: testFiles.length,
    ciDetected,
    testsLabel: `${testFiles.length} test file(s)${ciDetected ? ' + GitHub Actions CI' : ''}`,
    sparkline: buildSparkline(commits),
    cadenceNote:
      uniqueDays.size >= 3
        ? `Commits span ${uniqueDays.size} distinct days across ${files.length} files—consistent with iterative debugging and incremental feature delivery.`
        : `All ${commits.length} commit(s) landed in ${uniqueDays.size || 1} day(s) across ${files.length} files—recommend probing author ownership live.`,
    languages: [
      ...(langList.length ? langList.slice(0, 4) : [lang]),
      ...(ciDetected ? ['GitHub CI'] : []),
      ...(testFiles.length ? ['Tested'] : []),
    ],
    keyFiles,
    recentCommits: commits.slice(0, 4).map(c => ({
      msg: (c.commit?.message || '').split('\n')[0].slice(0, 68),
      author: c.commit?.author?.name || parsed.owner,
      date: (c.commit?.author?.date || '').slice(0, 10),
    })),
    questions,
  };
}
