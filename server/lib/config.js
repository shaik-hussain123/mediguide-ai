/** Server configuration from environment variables, with safe local defaults. */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

/** JWT and at-rest encryption secrets: from env, else generated once and kept in data/.secrets.json (0600). */
function loadSecrets() {
  const file = path.join(DATA_DIR, '.secrets.json');
  let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
  let dirty = false;
  for (const k of ['jwt', 'box']) if (!s[k]) { s[k] = crypto.randomBytes(32).toString('hex'); dirty = true; }
  if (dirty) fs.writeFileSync(file, JSON.stringify(s), { mode: 0o600 });
  return s;
}
const secrets = loadSecrets();

/** Prefer explicit modern settings; legacy MONGO_URI is only used for production. */
export function resolveMongoSettings(env = process.env) {
  const localDefault = 'mongodb://localhost:27017/mediguide_db';
  const configuredUrl = env.MONGODB_URI || env.MONGODB_URL
    || (env.NODE_ENV === 'production' ? env.MONGO_URI : '')
    || localDefault;
  const databaseName = env.DATABASE_NAME || 'mediguide_db';

  // Keep local connections pointed at the configured database even if the URI
  // contains only a host (a common local development setting).
  let mongodbUrl = configuredUrl;
  try {
    const parsed = new URL(configuredUrl);
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) && !parsed.pathname.replace(/^\/+/, '')) {
      parsed.pathname = `/${databaseName}`;
      mongodbUrl = parsed.toString().replace(/\/$/, '');
    }
  } catch { /* MongoClient will report malformed configured values. */ }
  return { mongodbUrl, databaseName };
}

const mongoSettings = resolveMongoSettings();

export const config = {
  port: Number(process.env.PORT || 5600),
  dataDir: DATA_DIR,
  dbFile: process.env.DB_FILE || path.join(DATA_DIR, 'mediguide.db'),
  jwtSecret: process.env.JWT_SECRET || secrets.jwt,
  boxSecret: process.env.SERVER_SECRET || secrets.box,
  production: process.env.NODE_ENV === 'production',
  accessTtl: 15 * 60,                       // seconds
  refreshTtl: 14 * 24 * 3600,
  ollamaEndpoint: process.env.OLLAMA_ENDPOINT || 'http://localhost:11434',
  ollamaModel: ['llama3.2', 'llama3.2:latest'].includes(process.env.OLLAMA_MODEL) ? process.env.OLLAMA_MODEL : 'llama3.2:latest',
  ollamaVisionModel: process.env.OLLAMA_VISION_MODEL || 'qwen3-vl:4b',
  ncbiEmail: process.env.NCBI_EMAIL || '',
  ollamaModels: ['llama3.2:latest'],
  ollamaVisionModels: ['qwen3-vl:4b', 'llava:latest'],
  ...mongoSettings,
  nominatimEndpoint: process.env.NOMINATIM_ENDPOINT || 'https://nominatim.openstreetmap.org/search',
  oauth: {
    authUrl: process.env.OAUTH_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: process.env.OAUTH_TOKEN_URL || 'https://oauth2.googleapis.com/token',
    userinfoUrl: process.env.OAUTH_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo',
    clientId: process.env.OAUTH_CLIENT_ID || '',
    clientSecret: process.env.OAUTH_CLIENT_SECRET || '',
    redirectUri: process.env.OAUTH_REDIRECT_URI || `http://localhost:${process.env.PORT || 5600}/api/auth/oauth/callback`,
    scope: 'openid email profile',
  },
};
