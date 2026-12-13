import { addToShortlist, getShortlist, removeFromShortlist } from '../server/services/store.js';

export default function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ shortlist: getShortlist() });
  }
  if (req.method === 'POST') {
    const item = req.body;
    if (!item || !item.repo) {
      return res.status(400).json({ error: 'Missing repo field.' });
    }
    return res.status(200).json({ shortlist: addToShortlist(item) });
  }
  if (req.method === 'DELETE') {
    const id = req.query?.id || '';
    return res.status(200).json({ shortlist: removeFromShortlist(String(id)) });
  }
  return res.status(405).json({ error: 'Method not allowed' });
}
