/** Exhaustive Gemini model tester — outputs model name + status code only, never the key. */
import { openDb, getSetting } from './server/lib/db.js';
import { open } from './server/lib/security.js';

openDb();
const encrypted = getSetting('ai_key');
const key = open(encrypted);
if (!key) { console.log('No key found.'); process.exit(1); }
console.log('Key present, length:', key.length);

const https = await import('node:https');
const body = JSON.stringify({
  contents: [{ parts: [{ text: 'Say hi.' }] }],
  generationConfig: { maxOutputTokens: 5 },
});

// Exhaustive list of Gemini vision-compatible models
const candidates = [
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-flash-002',
  'gemini-1.5-pro',
  'gemini-1.5-pro-latest',
  'gemini-exp-1206',
  'gemini-exp-1114',
];

for (const model of candidates) {
  const promise = new Promise((resolve) => {
    const req = https.default.request(
      { hostname: 'generativelanguage.googleapis.com',
        path: `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Content-Length': Buffer.byteLength(body) } },
      res => {
        let d = '';
        res.on('data', c => d += c);
        res.on('end', () => {
          // Only print status + first 100 chars of error/body
          const info = (d || '').slice(0, 120);
          console.log(`${model.padEnd(30)} ${res.statusCode}  ${info}`);
          resolve();
        });
      }
    );
    req.on('error', e => { console.log(`${model.padEnd(30)} ERROR ${e.message}`); resolve(); });
    req.write(body);
    req.end();
  });
  await promise;
  await new Promise(r => setTimeout(r, 400));
}

process.exit(0);
