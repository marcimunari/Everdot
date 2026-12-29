import { store, vapid, keyOf, validSub, localNow, quoteFor, quoteMsg, send } from '../../lib/push.mjs';

const bad = (error, status = 400) => Response.json({ error }, { status });

export default async req => {
  const s = store();
  if (req.method === 'GET') return Response.json({ key: (await vapid(s)).publicKey });
  if (req.method !== 'POST') return bad('Metodo non valido', 405);
  let b; try { b = await req.json(); } catch { return bad('Richiesta non valida'); }
  if (!validSub(b?.sub)) return bad('Iscrizione non valida');
  const sub = { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } }, id = keyOf(sub), old = await s.get(id, { type: 'json' });

  if (b.action === 'remove') { await s.delete(id); return Response.json({ ok: true }); }
  if (b.action === 'save') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) || !/^\d{4}-\d\d-\d\d$/.test(b.start) || isNaN(Date.parse(b.start))) return bad('Dati non validi');
    let t; try { t = localNow(b.tz); } catch { return bad('Fuso orario non valido'); }
    // Se l'ora di oggi è già passata si parte da domani.
    const [h, m] = b.time.split(':').map(Number);
    const last = old && old.time === b.time ? old.last : old?.last === t.date || t.min >= h * 60 + m ? t.date : '';
    // Delle capsule arriva solo la data di apertura, mai il testo.
    const caps = [...new Set(Array.isArray(b.caps) ? b.caps : [])].filter(d => /^\d{4}-\d\d-\d\d$/.test(d) && (d > t.date || (d === t.date && last !== t.date))).slice(0, 200);
    await s.setJSON(id, { sub, time: b.time, tz: b.tz, start: b.start, last, caps });
    return Response.json({ ok: true });
  }
  if (b.action === 'test') {
    if (!old) return bad('Attiva prima le notifiche', 404);
    try { await send(old.sub, quoteMsg(quoteFor(old.start, localNow(old.tz).date)), await vapid(s)); return Response.json({ ok: true }); }
    catch (e) { console.error('push', e.statusCode, e.body); return bad('Invio non riuscito' + (e.statusCode ? ' (' + e.statusCode + ')' : ''), 502); }
  }
  return bad('Azione non valida');
};

export const config = { path: '/api/push' };
