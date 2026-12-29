import { getStore } from '@netlify/blobs';
import webpush from 'web-push';
import { createHash } from 'node:crypto';
import QUOTES from './quotes.mjs';

export const store = () => getStore({ name: 'everdot', consistency: 'strong' });

// Le chiavi VAPID si creano da sole al primo uso e restano nello store privato del sito.
export async function vapid(s = store()) {
  let k = await s.get('vapid', { type: 'json' });
  if (!k) {
    await s.setJSON('vapid', webpush.generateVAPIDKeys(), { onlyIfNew: true });
    k = await s.get('vapid', { type: 'json' });
  }
  return k;
}

export const keyOf = sub => 'sub/' + createHash('sha256').update(sub.endpoint).digest('hex');

// Accetta solo i server push dei browser: evita che la funzione chiami indirizzi arbitrari.
export function validSub(sub) {
  try {
    const u = new URL(sub.endpoint);
    return u.protocol === 'https:' && !!sub.keys?.p256dh && !!sub.keys?.auth &&
      /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
}

export function localNow(tz, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}

export function quoteFor(start, date) {
  const n = Math.max(0, Math.round((Date.parse(date) - Date.parse(start)) / 864e5));
  return QUOTES[n % QUOTES.length];
}

// Da inviare se l'ora è passata da meno di 3 ore e oggi non è ancora partita.
export function due(r, d = new Date()) {
  const { date, min } = localNow(r.tz, d), [h, m] = r.time.split(':').map(Number), late = min - (h * 60 + m);
  return r.last !== date && late >= 0 && late < 180 ? date : null;
}

export const quoteMsg = ([text, author]) => ({ title: author, body: text, tag: 'frase' });
export const CAPSULE = { title: 'È arrivata una capsula del tempo', body: 'Te la sei scritta tu. Aprila in Everdot.', tag: 'capsula' };

export async function send(sub, msg, keys) {
  // Indirizzo di contatto richiesto dallo standard VAPID.
  webpush.setVapidDetails(process.env.URL?.startsWith('https://') ? process.env.URL : 'https://example.com', keys.publicKey, keys.privateKey);
  return webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 10800, urgency: 'high', timeout: 8000 });
}
