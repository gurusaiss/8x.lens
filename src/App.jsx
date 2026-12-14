import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  GitCommit,
  Layers,
  Lock,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { analyzeGitHubRepo, PRESET_REPORTS } from './services/githubAnalyzer';

const FALLBACK_SHORTLIST = [
  { id: 'gurusaiss/Skill-AI', candidate: 'Guru Sai Sumith', repo: 'gurusaiss/Skill-AI', url: 'https://github.com/gurusaiss/Skill-AI', score: 92, cadence: '24 commits / 6 days', tests: '14 tests + property', verdict: 'strong' },
  { id: 'ananya/realtime-rag', candidate: 'Ananya R.', repo: 'ananya/realtime-rag', url: 'https://github.com/ananya/realtime-rag', score: 88, cadence: '16 commits / 4 days', tests: '9 tests + CI', verdict: 'strong' },
  { id: 'applicant/takehome-api', candidate: 'Marcus T.', repo: 'applicant/takehome-api', url: 'https://github.com/applicant/takehome-api', score: 28, cadence: '1 commit (3,840 lines)', tests: '0 tests found', verdict: 'risk' },
];

function getWorkspaceId() {
  let id = localStorage.getItem('8xlens_ws_id');
  if (!id) {
    id = 'ws_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('8xlens_ws_id', id);
  }
  return id;
}

export default function App() {
  const [screen, setScreen] = useState('landing'); // landing | scan | report | shortlist
  const [repoInput, setRepoInput] = useState('https://github.com/gurusaiss/Skill-AI');
  const [report, setReport] = useState(PRESET_REPORTS.real);
  const [reportTab, setReportTab] = useState('founder'); // founder | builder
  const [cardStyle, setCardStyle] = useState('Projects');
  const [usage, setUsage] = useState({ checksUsed: 0, plan: 'free', limit: 3 });
  const [shortlist, setShortlist] = useState(FALLBACK_SHORTLIST);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallFromLimit, setPaywallFromLimit] = useState(false);
  const [scanStep, setScanStep] = useState(1);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState('');
  const [checkContext, setCheckContext] = useState('');
  const [ghToken, setGhToken] = useState('');
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);

  // Admin Portal State
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('8xlens_admin_token') || '');
  const [adminEmail, setAdminEmail] = useState('admin@8x.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminWorkspaces, setAdminWorkspaces] = useState([]);
  const [grantTarget, setGrantTarget] = useState('');
  const [grantPlan, setGrantPlan] = useState('unlimited');
  const [grantCycle, setGrantCycle] = useState('yearly');
  const [grantReset, setGrantReset] = useState(true);

  const wsHeaders = {
    'Content-Type': 'application/json',
    'x-workspace-id': getWorkspaceId(),
    ...(ghToken ? { 'x-github-token': ghToken } : {}),
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  useEffect(() => {
    // Load persistent usage & shortlist from backend when running full-stack
    fetch('/api/usage', { headers: { 'x-workspace-id': getWorkspaceId() } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setUsage(d); })
      .catch(() => {});

    fetch('/api/shortlist')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.shortlist) setShortlist(d.shortlist); })
      .catch(() => {});

    // Deep link support: ?card=owner/repo, ?check=company-role, or ?admin=1 / /admin
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1' || window.location.pathname === '/admin') {
      const savedAdmin = sessionStorage.getItem('8xlens_admin_token');
      setScreen(savedAdmin ? 'admin' : 'admin-login');
    }
    const checkParam = params.get('check');
    if (checkParam) {
      setCheckContext(checkParam.replace(/[-_]+/g, ' ').toUpperCase());
    }
    const cardParam = params.get('card');
    if (cardParam && cardParam.includes('/')) {
      const [owner, repo] = cardParam.split('/');
      fetch(`/api/report/${owner}/${repo}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(async (d) => {
          if (d?.report) {
            setReport(d.report);
            setReportTab('builder');
            setScreen('report');
          } else {
            const live = await analyzeGitHubRepo(`https://github.com/${owner}/${repo}`);
            setReport(live);
            setReportTab('builder');
            setScreen('report');
          }
        })
        .catch(() => {});
    }
  }, []);

  const isPaid = usage.plan !== 'free';

  const runAnalysis = async (mode) => {
    if (!isPaid && usage.checksUsed >= usage.limit) {
      setPaywallFromLimit(true);
      setPaywallOpen(true);
      return;
    }
    setErrorMsg('');
    setScreen('scan');
    setScanStep(1);

    const t1 = setTimeout(() => setScanStep(2), 450);
    const t2 = setTimeout(() => setScanStep(3), 900);

    try {
      let result;
      let targetUrl = repoInput;
      if (mode === 'real') {
        targetUrl = PRESET_REPORTS.real.url;
        setRepoInput(targetUrl);
      }

      if (mode === 'dump') {
        result = PRESET_REPORTS.dump;
        setRepoInput(result.url);
        setUsage((u) => ({ ...u, checksUsed: u.checksUsed + 1 }));
      } else {
        // Try backend API first, fall back to direct browser GitHub REST API
        let apiHandled = false;
        try {
          const apiRes = await fetch('/api/analyze', {
            method: 'POST',
            headers: wsHeaders,
            body: JSON.stringify({ url: targetUrl }),
          });
          if (apiRes.status === 402) {
            clearTimeout(t1);
            clearTimeout(t2);
            setPaywallFromLimit(true);
            setPaywallOpen(true);
            setScreen('landing');
            return;
          }
          if (apiRes.ok) {
            const payload = await apiRes.json();
            result = payload.report;
            if (payload.usage) setUsage(payload.usage);
            apiHandled = true;
          } else if (apiRes.status === 400) {
            const errBody = await apiRes.json();
            throw new Error(errBody.error || 'Invalid repository.');
          }
        } catch (netErr) {
          if (netErr.message && !netErr.message.includes('Failed to fetch')) {
            throw netErr;
          }
        }
        if (!apiHandled) {
          result = await analyzeGitHubRepo(targetUrl, ghToken);
          setUsage((u) => ({ ...u, checksUsed: u.checksUsed + 1 }));
        }
      }

      setTimeout(() => {
        setReport(result);
        setReportTab('founder');
        setScreen('report');
      }, 1150);
    } catch (err) {
      clearTimeout(t1);
      clearTimeout(t2);
      setErrorMsg(err.message || 'Could not analyze repository.');
      setScreen('landing');
    }
  };

  const exportCandidateDossier = () => {
    const qsHtml = (report.questions || []).map((q, i) => `<li><b>Q${i + 1}:</b> ${q}</li>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>8x.lens Dossier - ${report.owner}/${report.title}</title>
<style>body{font-family:Inter,Arial,sans-serif;margin:36px;color:#0f172a;}h1{margin-bottom:4px;}
.badge{display:inline-block;padding:4px 10px;border-radius:6px;background:#e0f2fe;color:#0369a1;font-weight:700;font-size:12px;}
.box{border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:16px 0;}</style></head><body>
<span class="badge">${report.badge} • ${report.score}/100</span>
<h1>${report.owner}/${report.title}</h1>
<p><a href="${report.url}">${report.url}</a></p>
<div class="box"><h3>Commit &amp; Test Signal</h3><p>${report.cadenceLabel} | ${report.testsLabel}</p><p>${report.cadenceNote}</p></div>
<div class="box"><h3>Architecture Summary</h3><p>${report.summary}</p></div>
<div class="box"><h3>3 Repo-Specific Interview Questions</h3><ol>${qsHtml}</ol></div>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `8xlens-${report.title}-dossier.html`;
    a.click();
    showToast(`Exported 8xlens-${report.title}-dossier.html!`);
  };

  const handleAddToShortlist = async () => {
    const entry = {
      id: `${report.owner}/${report.title}`,
      candidate: report.owner,
      repo: `${report.owner}/${report.title}`,
      url: report.url,
      score: report.score,
      cadence: report.cadenceLabel,
      tests: report.testsLabel,
      verdict: report.verdict,
    };
    try {
      const r = await fetch('/api/shortlist', {
        method: 'POST',
        headers: wsHeaders,
        body: JSON.stringify(entry),
      });
      if (r.ok) {
        const data = await r.json();
        setShortlist(data.shortlist);
        showToast(`Added ${entry.repo} to Founder Shortlist!`);
        return;
      }
    } catch {
      // Static fallback
    }
    setShortlist((prev) => [entry, ...prev.filter((x) => x.id !== entry.id)]);
    showToast(`Added ${entry.repo} to Founder Shortlist!`);
  };

  const handleRemoveShortlist = async (id) => {
    try {
      await fetch(`/api/shortlist/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // Ignore
    }
    setShortlist((prev) => prev.filter((item) => item.id !== id));
    showToast('Removed from shortlist');
  };

  const exportShortlistCsv = () => {
    const header = 'Candidate,Repository,Ownership_Score,Commit_Pattern,Tests_CI,URL\n';
    const rows = shortlist
      .map((s) => `"${s.candidate}","${s.repo}",${s.score},"${s.cadence}","${s.tests}","${s.url}"`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '8xlens-founder-shortlist.csv';
    a.click();
    showToast('Exported 8xlens-founder-shortlist.csv!');
  };

  const handleCheckout = async (plan) => {
    try {
      const r = await fetch('/api/checkout', {
        method: 'POST',
        headers: wsHeaders,
        body: JSON.stringify({ plan }),
      });
      if (r.ok) {
        const data = await r.json();
        setUsage(data.usage);
      } else {
        setUsage({ checksUsed: usage.checksUsed, plan, limit: plan === 'agency' ? 250 : 50 });
      }
    } catch {
      setUsage({ checksUsed: usage.checksUsed, plan, limit: plan === 'agency' ? 250 : 50 });
    }
    setPaywallOpen(false);
    showToast(`${plan === 'agency' ? 'Agency' : 'Startup Team'} Plan activated!`);
  };

  const openUpgrade = (fromLimit = false) => {
    setPaywallFromLimit(fromLimit);
    setPaywallOpen(true);
  };

  const loadAdminWorkspaces = async (tok = adminToken) => {
    try {
      const r = await fetch('/api/admin/workspaces', { headers: { 'x-admin-token': tok } });
      if (r.ok) {
        const data = await r.json();
        setAdminWorkspaces(data.workspaces || []);
        return;
      }
    } catch {
      // Static fallback
    }
    setAdminWorkspaces([{ id: getWorkspaceId(), ...usage }]);
  };

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setAdminError('');
    try {
      const r = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail.trim().toLowerCase(), password: adminPassword.trim(), action: 'login' }),
      });
      if (r.ok) {
        const data = await r.json();
        sessionStorage.setItem('8xlens_admin_token', data.token);
        setAdminToken(data.token);
        await loadAdminWorkspaces(data.token);
        setScreen('admin');
        showToast('Signed in to Admin Portal');
        return;
      }
      if (r.status === 401) {
        setAdminError('Invalid admin email or password.');
        return;
      }
    } catch {
      // Static fallback when Express isn't running
    }
    if (adminEmail.trim().toLowerCase() === 'admin@8x.com' && adminPassword.trim() === 'admin8X@1234') {
      const tok = '8xlens-admin-session-token';
      sessionStorage.setItem('8xlens_admin_token', tok);
      setAdminToken(tok);
      setAdminWorkspaces([{ id: getWorkspaceId(), ...usage }]);
      setScreen('admin');
      showToast('Signed in to Admin Portal');
    } else {
      setAdminError('Invalid admin email or password.');
    }
  };

  const handleAdminGrant = async (wsId, plan, cycle, reset = false) => {
    const target = (wsId || getWorkspaceId()).trim();
    try {
      const r = await fetch('/api/admin/grant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
        body: JSON.stringify({ workspaceId: target, plan, billingCycle: cycle, resetUsage: reset }),
      });
      if (r.ok) {
        const data = await r.json();
        setAdminWorkspaces(data.workspaces || []);
        if (target === getWorkspaceId()) {
          setUsage(data.workspace);
        }
        showToast(`Granted ${plan.toUpperCase()} (${cycle}) to ${target}`);
        return;
      }
    } catch {
      // Static fallback
    }
    const limit = plan === 'unlimited' ? -1 : plan === 'agency' ? (cycle === 'yearly' ? 3000 : 250) : plan === 'team' ? (cycle === 'yearly' ? 600 : 50) : 3;
    const updated = { id: target, checksUsed: reset ? 0 : usage.checksUsed, plan, billingCycle: plan === 'unlimited' ? 'unlimited' : cycle, limit };
    setAdminWorkspaces((prev) => {
      const exists = prev.some((w) => w.id === target);
      return exists ? prev.map((w) => (w.id === target ? updated : w)) : [updated, ...prev];
    });
    if (target === getWorkspaceId()) setUsage(updated);
    showToast(`Granted ${plan.toUpperCase()} (${cycle}) to ${target}`);
  };

  const shareableCardUrl = `${window.location.origin}/?card=${report.owner}/${report.title}`;

  return (
    <div
      className="min-h-screen flex flex-col bg-[#0b0b0c] text-[#f5f3ef] overflow-x-hidden"
      style={{ backgroundImage: 'radial-gradient(55% 35% at 88% 0%, rgba(255, 122, 0, 0.08), transparent 70%)' }}
    >
      <header className="sticky top-0 z-30 border-b border-[#2b251f] bg-[#0b0b0c]/95 backdrop-blur-md">
        <div className="w-full px-4 sm:px-8 lg:px-10 py-3 flex items-center justify-between gap-4 flex-wrap">
          <button onClick={() => setScreen('landing')} className="flex items-center gap-2.5 text-left">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#ffb01f] to-[#ff7a00] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-[#0b0b0c]" />
            </div>
            <span className="font-display font-extrabold text-lg tracking-tight text-white">8x.lens</span>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#1a120d] text-[#ffd465] border border-[#ffb01f]/30">
              for 8x.careers
            </span>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-[#141210] border border-[#2b251f] text-zinc-300 tabular-nums">
              <span>
                {usage.plan === 'unlimited' || usage.limit === -1
                  ? '∞ UNLIMITED'
                  : isPaid
                  ? `${usage.plan.toUpperCase()} (${usage.billingCycle || 'monthly'}) • ${usage.checksUsed}/${usage.limit}`
                  : `Free Checks: ${usage.checksUsed} / ${usage.limit}`}
              </span>
              <button
                type="button"
                title="Reset demo session"
                onClick={() => {
                  localStorage.removeItem('8xlens_ws_id');
                  setUsage({ checksUsed: 0, plan: 'free', limit: 3 });
                  setScreen('landing');
                  showToast('Demo session reset (0 / 3 free checks)');
                }}
                className="text-zinc-500 hover:text-[#ffb01f] transition pl-1 border-l border-[#2b251f]"
              >
                Reset
              </button>
            </div>
            <button
              onClick={() => setScreen('landing')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition ${
                screen === 'landing' ? 'border-[#ffb01f] bg-[#ffb01f]/10 text-[#ffd465]' : 'border-[#2b251f] bg-[#141210] text-zinc-300 hover:border-[#3f372e]'
              }`}
            >
              Verify Repo
            </button>
            <button
              onClick={() => setScreen('shortlist')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition flex items-center gap-1.5 ${
                screen === 'shortlist' ? 'border-[#ffb01f] bg-[#ffb01f]/10 text-[#ffd465]' : 'border-[#2b251f] bg-[#141210] text-zinc-300 hover:border-[#3f372e]'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Shortlist ({shortlist.length})
            </button>
            <button
              onClick={() => setScreen('brief')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition ${
                screen === 'brief' ? 'border-[#ffb01f] bg-[#ffb01f]/10 text-[#ffd465]' : 'border-[#2b251f] bg-[#141210] text-zinc-300 hover:border-[#3f372e]'
              }`}
            >
              Product &amp; GTM
            </button>
            <button
              onClick={() => {
                if (adminToken) {
                  loadAdminWorkspaces(adminToken);
                  setScreen('admin');
                } else {
                  setScreen('admin-login');
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition flex items-center gap-1.5 ${
                screen === 'admin' || screen === 'admin-login'
                  ? 'border-[#ff7a00] bg-[#ff7a00]/15 text-[#ffb01f]'
                  : 'border-[#2b251f] bg-[#141210] text-zinc-300 hover:border-[#3f372e]'
              }`}
            >
              <Lock className="w-3.5 h-3.5" /> Admin
            </button>
            <button
              onClick={() => openUpgrade(false)}
              className="px-3.5 py-1.5 rounded-lg text-sm font-bold bg-[#ffb01f] hover:bg-[#ffd465] text-[#0b0b0c] transition"
            >
              {isPaid ? 'Plan Active' : 'Upgrade ($99/mo)'}
            </button>
          </div>
        </div>
      </header>

      <main
        className={`flex-1 w-full px-4 sm:px-8 lg:px-10 py-6 ${
          screen === 'landing' || screen === 'scan' || screen === 'admin-login' ? 'flex flex-col justify-center' : ''
        }`}
      >
        {/* SCREEN 1: LANDING */}
        {screen === 'landing' && (
          <div className="space-y-8">
            <div className="grid lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 space-y-6">
                {checkContext && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#3080ff]/10 text-[#00a5ef] border border-[#3080ff]/30">
                    <ShieldCheck className="w-3.5 h-3.5" /> HIRING VERIFICATION INVITE: {checkContext}
                  </div>
                )}

                <div>
                  <div className="text-xs font-mono uppercase tracking-widest text-zinc-400 mb-3">
                    Live GitHub API • Proof-of-Work Verification
                  </div>
                  <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-white">
                    See the <span className="font-editorial italic font-normal text-[#ffb01f]">real engineering</span> behind any GitHub repo.
                  </h1>
                  <p className="mt-4 text-zinc-400 text-base sm:text-lg leading-relaxed max-w-2xl">
                    Verify commit-cadence proof, test hygiene, and repo-specific interview questions in under 30 seconds—or generate a Verified Card for <span className="text-[#ffd465] font-medium">8x.careers</span>.
                  </p>
                </div>

                <div className="surface-panel rounded-2xl p-4 sm:p-5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runAnalysis('custom');
                    }}
                    className="flex flex-col sm:flex-row gap-3"
                  >
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder="Paste any public GitHub repo URL (e.g. https://github.com/expressjs/express)"
                      className="flex-1 bg-[#0b0b0c] border border-[#2b251f] focus:border-[#ffb01f] outline-none rounded-xl px-4 py-3 text-zinc-100 font-mono text-sm placeholder:text-zinc-600"
                    />
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-xl font-bold bg-gradient-to-r from-[#ffb01f] to-[#ff7a00] hover:brightness-105 text-[#0b0b0c] transition flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      Analyze Repo <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {errorMsg && (
                    <div className="mt-3 text-sm text-[#fb2c36] bg-[#fb2c36]/10 border border-[#fb2c36]/30 rounded-lg px-3 py-2">
                      {errorMsg}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-zinc-500 font-mono uppercase tracking-wider">Samples:</span>
                    <button
                      onClick={() => runAnalysis('real')}
                      className="px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 hover:border-[#3ac530]/60 text-[#3ac530] font-medium transition"
                    >
                      Iterative Engineer (Skill-AI)
                    </button>
                    <button
                      onClick={() => runAnalysis('dump')}
                      className="px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 hover:border-[#fb2c36]/60 text-[#fb2c36] font-medium transition"
                    >
                      1-Shot Boilerplate Dump
                    </button>
                    <button
                      onClick={() => setShowTokenBox((v) => !v)}
                      className="ml-auto px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 font-medium transition"
                    >
                      {showTokenBox ? 'Hide Token' : 'Private Repo Token'}
                    </button>
                  </div>

                  {showTokenBox && (
                    <div className="mt-3 pt-3 border-t border-zinc-800">
                      <input
                        type="password"
                        value={ghToken}
                        onChange={(e) => setGhToken(e.target.value)}
                        placeholder="Optional GitHub PAT (ghp_...) for private repos & 5,000 req/hr (session-only)"
                        className="w-full bg-[#09090b] border border-zinc-800 focus:border-[#3080ff] outline-none rounded-lg px-3 py-2 text-zinc-200 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="surface-card rounded-xl p-4">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#00a5ef] mb-1.5">
                      <GitCommit className="w-4 h-4" /> 01 CADENCE
                    </div>
                    <div className="text-sm font-semibold text-zinc-100">Commit Timeline</div>
                    <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                      Distinguishes multi-day debugging from single-commit dumps.
                    </p>
                  </div>
                  <div className="surface-card rounded-xl p-4">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#3ac530] mb-1.5">
                      <Terminal className="w-4 h-4" /> 02 VERIFICATION
                    </div>
                    <div className="text-sm font-semibold text-zinc-100">3 File-Specific Qs</div>
                    <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                      Probes real modules, commits, and scaling trade-offs live.
                    </p>
                  </div>
                  <div className="surface-card rounded-xl p-4">
                    <div className="flex items-center gap-2 text-xs font-mono text-zinc-300 mb-1.5">
                      <Layers className="w-4 h-4" /> 03 PORTFOLIO
                    </div>
                    <div className="text-sm font-semibold text-zinc-100">8x.careers Card</div>
                    <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                      Shareable proof-of-work card for hiring forms &amp; emails.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 roast-card rounded-[24px] p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#ffb01f]/15 pb-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#ffd465]/75">Live 8x.careers Proof Preview</div>
                    <div className="font-display font-bold text-lg text-white mt-0.5">gurusaiss/Skill-AI</div>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-bold tabular-nums text-[#ffb01f]">92<span className="text-xs text-zinc-400">/100</span></div>
                    <div className="text-[11px] font-mono text-[#3ac530]">HIGH SIGNAL</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-[#0b0b0c]/70 border border-[#ffb01f]/15 rounded-xl p-2.5">
                    <div className="text-xs text-zinc-400">Commits</div>
                    <div className="text-base font-bold tabular-nums text-white mt-0.5">24</div>
                  </div>
                  <div className="bg-[#0b0b0c]/70 border border-[#ffb01f]/15 rounded-xl p-2.5">
                    <div className="text-xs text-zinc-400">Active Days</div>
                    <div className="text-base font-bold tabular-nums text-white mt-0.5">6</div>
                  </div>
                  <div className="bg-[#0b0b0c]/70 border border-[#ffb01f]/15 rounded-xl p-2.5">
                    <div className="text-xs text-zinc-400">Tests</div>
                    <div className="text-base font-bold tabular-nums text-white mt-0.5">14</div>
                  </div>
                </div>

                <div className="bg-[#0b0b0c]/70 border border-[#ffb01f]/15 rounded-xl p-3.5">
                  <div className="text-[11px] font-mono uppercase text-[#ffd465]/80 mb-1.5">Sample Interview Probe</div>
                  <p className="text-xs text-zinc-200 leading-relaxed">
                    &ldquo;In <code className="text-[#ffb01f]">server/agent/Evaluator.js</code>, why did you add a deterministic fallback instead of trusting raw LLM JSON?&rdquo;
                  </p>
                </div>

                <button
                  onClick={() => runAnalysis('real')}
                  className="w-full py-2.5 rounded-xl text-xs font-bold bg-[#ffb01f] hover:bg-[#ffd465] text-[#0b0b0c] transition"
                >
                  Open Full Interactive Report →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 2: LIVE 30s SCAN */}
        {screen === 'scan' && (
          <div className="max-w-xl mx-auto py-16">
            <div className="surface-panel border border-slate-800 rounded-2xl p-8 shadow-2xl">
              <div className="flex items-center gap-3 mb-2">
                <Activity className="w-5 h-5 text-sky-400 animate-pulse" />
                <h2 className="text-xl font-bold">Inspecting Repository Ownership...</h2>
              </div>
              <p className="text-sm font-mono text-slate-400 mb-6 truncate">{repoInput}</p>

              {[
                { id: 1, text: 'Fetching GitHub commit cadence & diff timestamps' },
                { id: 2, text: 'Scanning test suites, CI workflows & file tree' },
                { id: 3, text: 'Synthesizing architecture summary & 3 interview questions' },
              ].map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center gap-3 p-3.5 rounded-xl border mb-3 text-sm font-semibold transition ${
                    scanStep > s.id
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : scanStep === s.id
                      ? 'bg-sky-500/10 border-sky-500/40 text-sky-200'
                      : 'bg-slate-900/50 border-slate-800 text-slate-500'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{s.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SCREEN 3: REPORT & BUILDER CARD */}
        {screen === 'report' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-2xl font-extrabold">{report.owner}/{report.title}</h2>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      report.verdict === 'strong'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : report.verdict === 'medium'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    }`}
                  >
                    {report.badge}
                  </span>
                  {report.isLiveApi && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-300 border border-sky-500/30">
                      LIVE GITHUB API
                    </span>
                  )}
                </div>
                <a href={report.url} target="_blank" rel="noreferrer" className="text-xs font-mono text-slate-400 hover:text-sky-300">
                  {report.url}
                </a>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    setRepoInput('');
                    setScreen('landing');
                  }}
                  className="px-3.5 py-2 rounded-xl text-sm font-bold bg-slate-900 border border-slate-700 hover:border-sky-400 text-slate-300"
                >
                  Verify Another Repo
                </button>
                <button
                  onClick={exportCandidateDossier}
                  className="px-3.5 py-2 rounded-xl text-sm font-bold bg-slate-900 border border-slate-700 hover:border-sky-400 text-slate-200 flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Export Dossier
                </button>
                <button
                  onClick={handleAddToShortlist}
                  className="px-3.5 py-2 rounded-xl text-sm font-bold bg-slate-900 border border-slate-700 hover:border-emerald-400 text-emerald-300 flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-4 h-4" /> Save to Shortlist
                </button>
                <button
                  onClick={() => setReportTab('founder')}
                  className={`px-4 py-2 rounded-xl text-sm font-bold transition ${
                    reportTab === 'founder' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 border border-slate-700 text-slate-300'
                  }`}
                >
                  Founder Hiring View
                </button>
                <button
                  onClick={() => setReportTab('builder')}
                  className={`px-4 py-2 rounded-xl text-sm font-bold transition ${
                    reportTab === 'builder' ? 'bg-sky-400 text-slate-950' : 'bg-slate-900 border border-slate-700 text-slate-300'
                  }`}
                >
                  Builder Card (8x.careers)
                </button>
              </div>
            </div>

            {reportTab === 'founder' ? (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="surface-card rounded-xl p-5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Ownership Score</div>
                    <div className="text-3xl font-bold tabular-nums mt-1 text-white">
                      {report.score} <span className="text-base font-normal text-zinc-500">/ 100</span>
                    </div>
                    <div className="w-full h-1.5 bg-[#0b0b0c] rounded-full mt-2.5 overflow-hidden border border-[#2b251f]">
                      <div
                        style={{ width: `${report.score}%` }}
                        className={`h-full rounded-full ${report.verdict === 'risk' ? 'bg-[#fb2c36]' : 'bg-[#3ac530]'}`}
                      />
                    </div>
                    <div className={`text-xs font-medium mt-2 ${report.verdict === 'risk' ? 'text-[#fb2c36]' : 'text-[#3ac530]'}`}>
                      {report.verdict === 'risk' ? 'High boilerplate / bulk dump risk' : 'Iterative author ownership verified'}
                    </div>
                  </div>
                  <div className="surface-card rounded-xl p-5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Commit Pattern</div>
                    <div className="text-3xl font-bold tabular-nums mt-1 text-white">{report.commitsCount} Commits</div>
                    <div className="text-xs text-zinc-400 mt-1.5">{report.cadenceLabel}</div>
                  </div>
                  <div className="surface-card rounded-xl p-5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Tests &amp; CI Signal</div>
                    <div className="text-3xl font-bold tabular-nums mt-1 text-white">{report.testsCount} Tests</div>
                    <div className="text-xs text-zinc-400 mt-1.5">{report.testsLabel}</div>
                  </div>
                </div>

                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-6 surface-panel rounded-xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Commit Cadence Timeline</div>
                      <span className="text-[11px] font-mono text-zinc-500">8 time buckets</span>
                    </div>
                    <div className="flex items-end gap-2 h-24 pt-2 border-b border-zinc-800/80 pb-2">
                      {report.sparkline.map((val, idx) => (
                        <div
                          key={idx}
                          title={`Bucket ${idx + 1}: ${val}% relative activity`}
                          style={{ height: `${val}%` }}
                          className={`flex-1 rounded-t transition-all ${
                            report.verdict === 'risk' && val > 50 ? 'bg-[#fb2c36]' : 'bg-[#ffb01f]'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-zinc-500 mt-1.5">
                      <span>Older commits</span>
                      <span>Latest commits</span>
                    </div>
                    <p className="text-sm text-zinc-300 mt-3 leading-relaxed">{report.cadenceNote}</p>
                    {report.recentCommits?.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-zinc-800 space-y-2">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Recent Commits</div>
                        {report.recentCommits.slice(0, 3).map((c, idx) => (
                          <div key={idx} className="flex justify-between gap-3 text-xs font-mono text-zinc-300">
                            <span className="truncate">{c.msg}</span>
                            <span className="text-zinc-500 shrink-0 tabular-nums">{c.date}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-6 surface-panel rounded-xl p-5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 mb-2">Architecture &amp; Key Files</div>
                    <p className="text-sm text-zinc-200 leading-relaxed">{report.summary}</p>
                    {(report.filesCount || report.stars !== undefined) && (
                      <div className="mt-3 flex flex-wrap gap-4 text-xs font-mono text-zinc-400">
                        {report.filesCount !== undefined && <span>Files: <b className="text-zinc-100 tabular-nums">{report.filesCount}</b></span>}
                        {report.stars !== undefined && <span>Stars: <b className="text-zinc-100 tabular-nums">{report.stars}</b></span>}
                        {report.forks !== undefined && <span>Forks: <b className="text-zinc-100 tabular-nums">{report.forks}</b></span>}
                      </div>
                    )}
                    {report.contributors?.length > 0 && (
                      <div className="mt-2.5 text-xs text-zinc-400">
                        Top Contributors: <span className="text-zinc-200">{report.contributors.map((u) => `${u.login} (${u.contributions})`).join(', ')}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-4">
                      {report.languages.map((tag) => (
                        <span key={tag} className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#09090b] border border-zinc-800 text-[#00a5ef]">
                          {tag}
                        </span>
                      ))}
                    </div>
                    {report.keyFiles.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {report.keyFiles.map((f) => (
                          <span key={f} className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 bg-[#09090b] px-2.5 py-1 rounded border border-zinc-800">
                            <FileCode2 className="w-3 h-3 text-zinc-500" /> {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="surface-panel rounded-xl p-6">
                  <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-[#ffb01f]" />
                      <h3 className="font-display font-bold text-base text-white">3 Repo-Specific Interview Questions</h3>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-[#ffb01f]/10 text-[#ffd465] border border-[#ffb01f]/30">
                      Team Plan ($99/mo)
                    </span>
                  </div>
                  <div className="grid lg:grid-cols-3 gap-3">
                    {report.questions.map((q, idx) => (
                      <div key={idx} className="bg-[#0b0b0c] border border-[#2b251f] border-t-2 border-t-[#ff7a00] rounded-xl p-4 text-sm text-zinc-200 leading-relaxed flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-mono text-[#ffb01f]">QUESTION 0{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(q);
                                showToast(`Copied Question 0${idx + 1}`);
                              }}
                              className="text-[11px] font-mono text-zinc-500 hover:text-[#ffd465] transition flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" /> Copy
                            </button>
                          </div>
                          {q}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* BUILDER VIEW: 8x.careers VERIFIED CARD */
              <div className="space-y-5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">8x.careers Layout:</span>
                  {['Projects', 'Case Study', 'Technical'].map((st) => (
                    <button
                      key={st}
                      onClick={() => setCardStyle(st)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold border transition ${
                        cardStyle === st ? 'border-[#3080ff] bg-[#3080ff]/15 text-white' : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="roast-card rounded-[24px] p-6 sm:p-8">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ffb01f]/15 pb-5">
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-[#3ac530]/10 text-[#3ac530] border border-[#3ac530]/30">
                        <ShieldCheck className="w-3.5 h-3.5" /> VERIFIED BY 8x.LENS • {cardStyle.toUpperCase()}
                      </span>
                      <h3 className="font-display text-2xl sm:text-3xl font-bold mt-3 text-white">{report.owner}/{report.title}</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Ready to embed on <span className="text-[#ffd465] font-medium">8x.careers/candidate/portfolio</span> or founder cold emails
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-mono uppercase text-zinc-400">Verified Signal</div>
                      <div className="text-4xl font-bold tabular-nums text-[#ffb01f]">{report.score}<span className="text-base text-zinc-500">/100</span></div>
                    </div>
                  </div>

                  {cardStyle === 'Case Study' ? (
                    <div className="grid md:grid-cols-3 gap-4 py-5 border-b border-zinc-800">
                      <div className="bg-[#09090b] border border-zinc-800 rounded-lg p-4">
                        <div className="text-[11px] font-mono uppercase text-zinc-500 mb-1.5">Architecture</div>
                        <p className="text-xs text-zinc-300 leading-relaxed">{report.summary}</p>
                      </div>
                      <div className="bg-[#09090b] border border-zinc-800 rounded-lg p-4">
                        <div className="text-[11px] font-mono uppercase text-zinc-500 mb-1.5">Execution Proof</div>
                        <p className="text-xs text-zinc-300 leading-relaxed">{report.cadenceNote}</p>
                      </div>
                      <div className="bg-[#09090b] border border-zinc-800 rounded-lg p-4">
                        <div className="text-[11px] font-mono uppercase text-zinc-500 mb-1.5">Verification</div>
                        <p className="text-xs text-zinc-300 leading-relaxed">{report.testsLabel} • {report.filesCount ?? report.keyFiles.length} tracked files</p>
                      </div>
                    </div>
                  ) : cardStyle === 'Technical' ? (
                    <div className="py-5 border-b border-zinc-800 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {report.languages.map((tag) => (
                          <span key={tag} className="px-2.5 py-1 rounded text-xs font-mono bg-[#09090b] border border-zinc-800 text-[#00a5ef]">{tag}</span>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {report.keyFiles.map((f) => (
                          <span key={f} className="text-xs font-mono text-zinc-300 bg-[#09090b] px-2.5 py-1 rounded border border-zinc-800">{f}</span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="py-5 text-sm text-zinc-200 leading-relaxed border-b border-zinc-800">
                      {report.summary}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-4 text-xs font-mono text-zinc-300">
                    <span>✓ {report.cadenceLabel}</span>
                    <span>•</span>
                    <span>✓ {report.testsLabel}</span>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(shareableCardUrl);
                        showToast(`Copied share link: ${shareableCardUrl}`);
                      }}
                      className="px-4 py-2.5 rounded-lg font-semibold text-sm bg-[#3080ff] hover:bg-[#256ef0] text-white flex items-center gap-2 transition"
                    >
                      <Copy className="w-4 h-4" /> Copy 8x.careers Card Link
                    </button>
                    <button
                      onClick={() => {
                        const snippet = `Verified Proof-of-Work (${report.score}/100): ${report.cadenceLabel}, ${report.testsLabel}. Full 8x.lens report: ${shareableCardUrl}`;
                        navigator.clipboard?.writeText(snippet);
                        showToast('Copied CEO cold-email proof snippet!');
                      }}
                      className="px-4 py-2.5 rounded-lg font-semibold text-sm bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 transition"
                    >
                      Copy CEO Cold-Email Snippet
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCREEN 5: FOUNDER SHORTLIST */}
        {screen === 'shortlist' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-extrabold">Founder Shortlist — AI Backend Engineer</h2>
                <p className="text-sm text-slate-400">Persisted applicants ranked by verified commit ownership &amp; test hygiene</p>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                {shortlist.length >= 2 && (
                  <button
                    onClick={() => setCompareOpen((v) => !v)}
                    className="px-4 py-2 rounded-xl font-bold text-sm bg-slate-900 border border-slate-700 hover:border-emerald-400 text-emerald-300"
                  >
                    {compareOpen ? 'Hide Comparison' : 'Compare Top 2'}
                  </button>
                )}
                <button
                  onClick={() => {
                    const link = `${window.location.origin}/?check=acme-backend-eng`;
                    navigator.clipboard?.writeText(link);
                    showToast(`Copied candidate check link: ${link}`);
                  }}
                  className="px-4 py-2 rounded-xl font-bold text-sm bg-slate-900 border border-slate-700 hover:border-sky-400 text-sky-300"
                >
                  Copy Candidate Check Link
                </button>
                <button
                  onClick={() => (isPaid ? exportShortlistCsv() : openUpgrade(false))}
                  className="px-4 py-2 rounded-xl font-bold text-sm bg-gradient-to-r from-sky-500 to-blue-600 text-white flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> {isPaid ? 'Export Shortlist (CSV)' : 'Export Shortlist ($99/mo)'}
                </button>
              </div>
            </div>

            {compareOpen && shortlist.length >= 2 && (
              <div className="grid md:grid-cols-2 gap-4">
                {shortlist.slice(0, 2).map((c, idx) => (
                  <div key={c.id} className="surface-panel border border-sky-500/40 rounded-2xl p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase text-sky-400">Rank #{idx + 1} Candidate</span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300">{c.score} / 100</span>
                    </div>
                    <h3 className="text-lg font-extrabold mt-2">{c.candidate}</h3>
                    <p className="text-xs font-mono text-slate-400">{c.repo}</p>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-sm text-slate-300 space-y-1">
                      <div>Commit Pattern: <b>{c.cadence}</b></div>
                      <div>Tests &amp; CI: <b>{c.tests}</b></div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="surface-panel border border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <th className="p-4">Candidate</th>
                    <th className="p-4">Repository</th>
                    <th className="p-4">Ownership</th>
                    <th className="p-4">Commit Pattern</th>
                    <th className="p-4">Tests / CI</th>
                    <th className="p-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {shortlist.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-900/50 transition">
                      <td className="p-4 font-bold">{row.candidate}</td>
                      <td className="p-4 font-mono text-xs text-slate-300">{row.repo}</td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            row.score >= 70 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {row.score} / 100
                        </span>
                      </td>
                      <td className="p-4 text-slate-300">{row.cadence}</td>
                      <td className="p-4 text-slate-300">{row.tests}</td>
                      <td className="p-4 flex items-center gap-2">
                        <button
                          onClick={() => {
                            setRepoInput(row.url);
                            runAnalysis(row.repo.includes('takehome-api') ? 'dump' : 'custom');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-sky-500 hover:text-slate-950 transition"
                        >
                          {row.score < 50 ? 'Inspect Flag' : 'Open Report'}
                        </button>
                        <button
                          onClick={() => handleRemoveShortlist(row.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SCREEN 6: ADMIN LOGIN */}
        {screen === 'admin-login' && (
          <div className="max-w-md mx-auto py-12">
            <form onSubmit={handleAdminLogin} className="surface-panel border border-slate-800 rounded-2xl p-7 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase">
                <Lock className="w-4 h-4" /> 8x.lens Admin Access
              </div>
              <h2 className="text-2xl font-extrabold">Sign in to Admin Portal</h2>
              <p className="text-xs text-slate-400">
                Manage monthly, yearly, and unlimited check licenses across startup workspaces.
              </p>
              <div>
                <label className="text-xs font-bold text-slate-400">Admin Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="mt-1 w-full bg-[#060911] border border-slate-700 focus:border-sky-400 outline-none rounded-xl px-3.5 py-2.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-400">Password</label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="mt-1 w-full bg-[#060911] border border-slate-700 focus:border-sky-400 outline-none rounded-xl px-3.5 py-2.5 text-sm text-slate-100"
                />
              </div>
              {adminError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  {adminError}
                </div>
              )}
              <button type="submit" className="w-full py-2.5 rounded-xl font-bold bg-gradient-to-r from-sky-500 to-blue-600 text-white">
                Sign In to Admin Portal
              </button>
              <div className="text-xs text-slate-500 pt-1">
                Default demo credentials: <code>admin@8x.com</code> / <code>admin8X@1234</code>
              </div>
            </form>
          </div>
        )}

        {/* SCREEN 7: ADMIN PORTAL */}
        {screen === 'admin' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  ADMIN PORTAL • LICENSE &amp; QUOTA CONTROL
                </span>
                <h2 className="text-2xl font-extrabold mt-2">Workspace Access &amp; Unlimited Grants</h2>
              </div>
              <button
                onClick={() => {
                  sessionStorage.removeItem('8xlens_admin_token');
                  setAdminToken('');
                  setScreen('landing');
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 border border-slate-700 text-slate-300 hover:border-rose-400"
              >
                Sign Out Admin
              </button>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              <div className="surface-panel border border-slate-800 rounded-2xl p-5">
                <div className="text-xs font-bold uppercase text-slate-400">Tracked Workspaces</div>
                <div className="text-3xl font-extrabold mt-1">{adminWorkspaces.length}</div>
              </div>
              <div className="surface-panel border border-slate-800 rounded-2xl p-5">
                <div className="text-xs font-bold uppercase text-slate-400">Paid / Unlimited</div>
                <div className="text-3xl font-extrabold mt-1 text-emerald-400">
                  {adminWorkspaces.filter((w) => w.plan !== 'free').length}
                </div>
              </div>
              <div className="surface-panel border border-slate-800 rounded-2xl p-5">
                <div className="text-xs font-bold uppercase text-slate-400">Total Checks Run</div>
                <div className="text-3xl font-extrabold mt-1 text-sky-400">
                  {adminWorkspaces.reduce((acc, w) => acc + (w.checksUsed || 0), 0)}
                </div>
              </div>
            </div>

            {/* Grant Access Form */}
            <div className="surface-panel border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-bold text-base">Grant Monthly, Yearly, or Unlimited Access</h3>
                <button
                  onClick={() => setGrantTarget(getWorkspaceId())}
                  className="text-xs font-semibold text-sky-300 hover:underline"
                >
                  Use Current Workspace ({getWorkspaceId()})
                </button>
              </div>
              <div className="grid sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={grantTarget}
                  onChange={(e) => setGrantTarget(e.target.value)}
                  placeholder="Workspace ID or startup@email.com"
                  className="sm:col-span-2 bg-[#060911] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono"
                />
                <select
                  value={grantPlan}
                  onChange={(e) => setGrantPlan(e.target.value)}
                  className="bg-[#060911] border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-100"
                >
                  <option value="unlimited">Unlimited Access (∞)</option>
                  <option value="team">Startup Team</option>
                  <option value="agency">Agency Plan</option>
                  <option value="free">Free Tier (3 checks)</option>
                </select>
                <select
                  value={grantCycle}
                  onChange={(e) => setGrantCycle(e.target.value)}
                  disabled={grantPlan === 'unlimited' || grantPlan === 'free'}
                  className="bg-[#060911] border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-100 disabled:opacity-50"
                >
                  <option value="monthly">Monthly Billing</option>
                  <option value="yearly">Yearly Billing</option>
                </select>
              </div>
              <div className="flex items-center justify-between flex-wrap gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={grantReset} onChange={(e) => setGrantReset(e.target.checked)} />
                  Reset usage counter to 0
                </label>
                <button
                  onClick={() => handleAdminGrant(grantTarget || getWorkspaceId(), grantPlan, grantCycle, grantReset)}
                  className="px-5 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-sky-500 to-blue-600 text-white"
                >
                  Grant Access Now
                </button>
              </div>
            </div>

            {/* Workspaces Table */}
            <div className="surface-panel border border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <th className="p-4">Workspace ID</th>
                    <th className="p-4">Plan</th>
                    <th className="p-4">Billing Cycle</th>
                    <th className="p-4">Usage / Quota</th>
                    <th className="p-4">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {adminWorkspaces.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-900/50">
                      <td className="p-4 font-mono text-xs text-slate-200">{w.id}</td>
                      <td className="p-4 font-bold uppercase text-sky-300">{w.plan}</td>
                      <td className="p-4 text-slate-300 capitalize">{w.billingCycle || 'monthly'}</td>
                      <td className="p-4 font-mono text-xs">
                        {w.limit === -1 || w.plan === 'unlimited' ? `${w.checksUsed || 0} / ∞ Unlimited` : `${w.checksUsed || 0} / ${w.limit}`}
                      </td>
                      <td className="p-4 flex flex-wrap gap-2">
                        <button
                          onClick={() => handleAdminGrant(w.id, 'unlimited', 'unlimited', false)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                        >
                          ∞ Unlimited
                        </button>
                        <button
                          onClick={() => handleAdminGrant(w.id, 'team', 'yearly', false)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30"
                        >
                          Team Yearly
                        </button>
                        <button
                          onClick={() => handleAdminGrant(w.id, 'free', 'monthly', true)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 text-slate-300"
                        >
                          Reset Free
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SCREEN 8: PRODUCT, METRICS, 2-WEEK BUILD & GTM PLAYBOOK */}
        {screen === 'brief' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2b251f] pb-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-widest text-[#ffb01f]">Product Strategy &amp; Economics</div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">8x.lens — Product, Metrics &amp; Path to $10K MRR</h2>
              </div>
              <button
                onClick={() => openUpgrade(false)}
                className="px-4 py-2 rounded-lg text-sm font-bold bg-[#ffb01f] hover:bg-[#ffd465] text-[#0b0b0c] transition"
              >
                View Live Paywall &amp; Pricing
              </button>
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 roast-card rounded-2xl p-6 space-y-4">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#ffd465]">1. Clear Path to Money &amp; Unit Economics</div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-[#0b0b0c]/75 border border-[#ffb01f]/15 rounded-xl p-3">
                    <div className="text-xs text-zinc-400">Free Hook</div>
                    <div className="text-lg font-bold text-white mt-0.5">3 Checks</div>
                    <div className="text-[11px] text-zinc-500">Zero signup</div>
                  </div>
                  <div className="bg-[#0b0b0c]/75 border border-[#ffb01f]/35 rounded-xl p-3">
                    <div className="text-xs text-[#ffd465]">Team Plan</div>
                    <div className="text-lg font-bold text-[#ffb01f] mt-0.5">$99/mo</div>
                    <div className="text-[11px] text-zinc-400">50 checks + Qs</div>
                  </div>
                  <div className="bg-[#0b0b0c]/75 border border-[#ffb01f]/15 rounded-xl p-3">
                    <div className="text-xs text-zinc-400">Agency Plan</div>
                    <div className="text-lg font-bold text-white mt-0.5">$249/mo</div>
                    <div className="text-[11px] text-zinc-500">250 checks + seats</div>
                  </div>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">
                  <b className="text-white">Why startups pay:</b> A single wasted senior engineering interview costs $150–$300 in engineer time. Saving 2 interviews/month makes the $99/mo Team plan 3x ROI-positive on day one.
                </p>
                <div className="bg-[#0b0b0c]/80 border border-[#2b251f] rounded-xl p-3.5 text-xs font-mono text-zinc-300">
                  Month-1/2 Model: 1,000 free teams × 10% conversion = <span className="text-[#3ac530] font-bold">100 paying teams × $99/mo = $9,900 MRR</span> (~$118.8K ARR)
                </div>
              </div>

              <div className="lg:col-span-6 surface-panel rounded-2xl p-6 space-y-4">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#00a5ef]">2. North Star Metric &amp; Month-1 Funnel</div>
                <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-xl p-4">
                  <div className="text-xs text-zinc-400">North Star Metric</div>
                  <div className="text-lg font-bold text-white mt-0.5">Verified Repo Reports Reviewed or Shared / Week</div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <div className="text-[11px] text-zinc-500">Repo Checks</div>
                    <div className="text-base font-bold tabular-nums text-white mt-0.5">1,000+</div>
                  </div>
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <div className="text-[11px] text-zinc-500">Card Shares</div>
                    <div className="text-base font-bold tabular-nums text-white mt-0.5">350+</div>
                  </div>
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <div className="text-[11px] text-zinc-500">Free → Paid</div>
                    <div className="text-base font-bold tabular-nums text-[#3ac530] mt-0.5">10%</div>
                  </div>
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <div className="text-[11px] text-zinc-500">Month-1 MRR</div>
                    <div className="text-base font-bold tabular-nums text-[#ffb01f] mt-0.5">$3K–$5K</div>
                  </div>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Funnel tracked: Landing → Repo Submitted (&lt;30s) → Questions/Card Viewed → 4th-Check Paywall Hit → Paid Team Conversion.
                </p>
              </div>

              <div className="lg:col-span-6 surface-panel rounded-2xl p-6 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#3ac530]">3. First 2-Week Build Scope</div>
                <div className="space-y-2 text-xs text-zinc-300">
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <b className="text-white">Week 1 (Core Signal):</b> GitHub REST analyzer (exact commits, timestamp cadence, test/CI scan) + deterministic ownership score + 3 file-specific interview questions.
                  </div>
                  <div className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <b className="text-white">Week 2 (Distribution &amp; Revenue):</b> 8x.careers Verified Builder Card + Founder Shortlist &amp; CSV export + 3-check paywall + Stripe/Admin entitlement.
                  </div>
                  <div className="bg-[#0b0b0c] border border-[#fb2c36]/30 rounded-lg p-3 text-zinc-400">
                    <b className="text-[#fb2c36]">Deliberately Left Out:</b> Heavy ATS integrations (Greenhouse/Lever webhooks), full org multi-repo crawling, and live video interview rooms.
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 surface-panel rounded-2xl p-6 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#ffb01f]">4. First 100 Paying Users Playbook</div>
                <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                  <li className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <b className="text-white">1. Built-in Candidate Viral Loop:</b> Builders embed 8x.careers Verified Cards in cold emails &amp; applications; founders click through to inspect and hit the 3-check paywall.
                  </li>
                  <li className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <b className="text-white">2. Direct Seed/Series-A Founder Outbound:</b> Run 8x.lens on 50 active YC/Work-at-a-Startup hiring founders&apos; open take-home repos and send them a 1-click shortlist link.
                  </li>
                  <li className="bg-[#0b0b0c] border border-[#2b251f] rounded-lg p-3">
                    <b className="text-white">3. 8x.careers Portfolio Distribution:</b> Native &ldquo;Verify with 8x.lens&rdquo; badge inside 8x.careers candidate portfolios converts existing hiring traffic at near-zero CAC.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* SCREEN 4: PAYWALL MODAL */}
      {paywallOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="roast-card rounded-[24px] max-w-3xl w-full p-7 shadow-2xl relative">
            <button onClick={() => setPaywallOpen(false)} className="absolute top-5 right-5 text-zinc-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono bg-[#ffb01f]/15 text-[#ffd465] border border-[#ffb01f]/30">
              <Lock className="w-3.5 h-3.5" />
              {paywallFromLimit ? '4TH REPO CHECK — FREE LIMIT REACHED' : 'UPGRADE YOUR HIRING WORKFLOW'}
            </span>
            <h2 className="font-display text-2xl font-bold text-white mt-3">Unlock Startup Team Verification</h2>
            <p className="text-sm text-zinc-300 mt-1">
              One senior engineer hour costs $80–$150. Saving just 2 hours/month makes <b className="text-[#ffd465]">8x.lens</b> 3x ROI-positive immediately.
            </p>

            <div className="grid sm:grid-cols-2 gap-4 mt-5">
              <div className="rounded-xl p-5 bg-[#0b0b0c] border-2 border-[#ffb01f]">
                <div className="text-xs font-mono uppercase text-[#ffb01f]">Startup Team (Recommended)</div>
                <div className="text-3xl font-bold tabular-nums text-white mt-1">$99 <span className="text-sm font-normal text-zinc-400">/ month</span></div>
                <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                  <li>✓ 50 repo &amp; take-home checks/month</li>
                  <li>✓ 3 custom BS-Detector interview Qs</li>
                  <li>✓ Side-by-side Shortlist &amp; CSV export</li>
                </ul>
                <button
                  onClick={() => handleCheckout('team')}
                  className="mt-5 w-full py-2.5 rounded-xl font-bold bg-[#ffb01f] hover:bg-[#ffd465] text-[#0b0b0c] transition"
                >
                  Start Team Plan ($99/mo)
                </button>
              </div>

              <div className="rounded-xl p-5 bg-[#0b0b0c] border border-[#2b251f]">
                <div className="text-xs font-mono uppercase text-zinc-400">Growth / Recruiting Agency</div>
                <div className="text-3xl font-bold tabular-nums text-white mt-1">$249 <span className="text-sm font-normal text-zinc-400">/ month</span></div>
                <ul className="mt-4 space-y-2 text-sm text-zinc-300">
                  <li>✓ 250 candidate checks/month</li>
                  <li>✓ Branded check links (8xlens.dev/you)</li>
                  <li>✓ Multi-seat team workspace</li>
                </ul>
                <button
                  onClick={() => handleCheckout('agency')}
                  className="mt-5 w-full py-2.5 rounded-xl font-bold bg-zinc-800 hover:bg-zinc-700 text-white transition"
                >
                  Start Agency Plan ($249/mo)
                </button>
              </div>
            </div>

            <div className="mt-4 bg-[#0b0b0c]/80 border border-[#2b251f] rounded-xl px-4 py-2.5 text-xs font-mono text-zinc-400 flex flex-wrap justify-between gap-2">
              <span>Unit Model: 1,000 free teams × 10% conv = 100 teams</span>
              <span className="text-[#3ac530] font-semibold">Target: $9,900 MRR</span>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[#3ac530] text-[#0b0b0c] font-bold text-sm shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
