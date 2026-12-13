import { analyzeRepoServer } from '../../../server/services/analyzer.js';
import { getSavedReport, saveReport } from '../../../server/services/store.js';

export default async function handler(req, res) {
  const { owner, repo } = req.query || {};
  if (!owner || !repo) {
    return res.status(400).json({ error: 'Missing owner or repo.' });
  }
  const cached = getSavedReport(owner, repo);
  if (cached) {
    return res.status(200).json({ report: cached });
  }
  try {
    const report = await analyzeRepoServer(`https://github.com/${owner}/${repo}`);
    saveReport(report);
    return res.status(200).json({ report });
  } catch (err) {
    return res.status(404).json({ error: err.message || 'Report not found.' });
  }
}
