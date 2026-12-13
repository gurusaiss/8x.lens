import { getWorkspaceUsage } from '../server/services/store.js';

export default function handler(req, res) {
  const wsId = String(req.headers['x-workspace-id'] || 'default').slice(0, 64);
  return res.status(200).json(getWorkspaceUsage(wsId));
}
