import { store, vapid, due, quoteFor, quoteMsg, CAPSULE, send } from '../../lib/push.mjs';

// Ogni 15 minuti: manda la frase a chi, nel suo fuso orario, ha raggiunto l'ora scelta.
export default async () => {
  const s = store(), { blobs } = await s.list({ prefix: 'sub/' });
  if (!blobs.length) return;
  const keys = await vapid(s);
  await Promise.all(blobs.map(async ({ key }) => {
    const r = await s.get(key, { type: 'json' }); if (!r) return;
    const date = due(r); if (!date) return;
    try {
      await send(r.sub, quoteMsg(quoteFor(r.start, date)), keys);
      let caps = r.caps || [];
      if (caps.some(d => d <= date)) {
        try { await send(r.sub, CAPSULE, keys); caps = caps.filter(d => d > date); }
        catch (e) { console.error('capsula', e.statusCode, e.message); }
      }
      await s.setJSON(key, { ...r, last: date, caps });
    } catch (e) {
      console.error('push', e.statusCode, e.body || e.message);
      if (e.statusCode === 404 || e.statusCode === 410) await s.delete(key);
    }
  }));
};

export const config = { schedule: '*/15 * * * *' };
