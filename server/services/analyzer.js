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

export function parseLastPageFromLinkHeader(linkHeader) {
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
    // All commits happened within 1 hour -> single-burst spike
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
    .filter(
      (f) =>
        /\.(js|ts|jsx|tsx|py|go|rs|java)$/i.test(f) &&
        !f.includes('node_modules') &&
        !/(config|setup|eslint|prettier)\./i.test(f)
    )
    .sort((a, b) => {
      const aCore = /(src|server|api|app|lib|agent|services)\//i.test(a) ? 0 : 1;
      const bCore = /(src|server|api|app|lib|agent|services)\//i.test(b) ? 0 : 1;
      return aCore - bCore;
    })
    .slice(0, 6);

  const commitMessages = commits.map((c) => (c.commit?.message || '').split('\n')[0]).filter(Boolean);
  const langList = Object.keys(langsJson);
  const lang = repoMeta.language || langList[0] || 'Code';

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
    stars: repoMeta.stargazers_count || 0,
    forks: repoMeta.forks_count || 0,
    filesCount: files.length,
    contributors: Array.isArray(contribJson)
      ? contribJson.slice(0, 4).map((u) => ({ login: u.login, contributions: u.contributions }))
      : [],
    summary: aiInsights.summary,
    commitsCount: totalCommits,
    activeDays: uniqueDays.size || 1,
    cadenceLabel: `${totalCommits.toLocaleString()} total commits (${uniqueDays.size || 1} recent active days)`,
    testsCount: testFiles.length,
    ciDetected,
    testsLabel: `${testFiles.length} test file(s)${ciDetected ? ' + GitHub Actions CI' : ''}`,
    sparkline: buildSparkline(commits),
    cadenceNote:
      uniqueDays.size >= 3
        ? `Commits span ${uniqueDays.size} distinct days across ${files.length} files—consistent with iterative debugging and delivery.`
        : `All ${commits.length} commit(s) landed in ${uniqueDays.size || 1} day(s) across ${files.length} files—recommend probing ownership live.`,
    languages: [
      ...(langList.length ? langList.slice(0, 4) : [lang]),
      ...(ciDetected ? ['GitHub CI'] : []),
      ...(testFiles.length ? ['Tested'] : []),
    ],
    keyFiles: keyFiles.slice(0, 4),
    recentCommits: commits.slice(0, 5).map((c) => ({
      msg: (c.commit?.message || '').split('\n')[0].slice(0, 72),
      author: c.commit?.author?.name || parsed.owner,
      date: (c.commit?.author?.date || '').slice(0, 10),
    })),
    questions: aiInsights.questions,
  };
}
