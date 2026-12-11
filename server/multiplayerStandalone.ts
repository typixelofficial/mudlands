/**
 * MUDLANDS – Standalone Dedicated Multiplayer Server Entrypoint
 *
 * Optional standalone mode for hosting the authoritative multiplayer engine on a
 * dedicated cloud node (e.g. Cloud Run, Fly.io, Railway, DigitalOcean, VPS) separate
 * from the frontend host. In default full-stack mode, `server.ts` already mounts
 * MudlandsMultiplayerEngine directly on port 3000.
 *
 * Run standalone:
 *   MULTIPLAYER_PORT=4000 SESSION_SECRET=<secret> ALLOWED_ORIGINS=https://your-game.com npx tsx server/multiplayerStandalone.ts
 */

import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MudlandsMultiplayerEngine } from './multiplayerEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.MULTIPLAYER_PORT || process.env.PORT || 4000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = path.resolve(__dirname, '..', '.mudlands-data');
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Strict origin allowlist CORS (never wildcard '*' on authenticated endpoints)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const requireAdminStandalone: express.RequestHandler = (req, res, next) => {
  const expected = process.env.MUDLANDS_ADMIN_PASSCODE?.trim();
  const auth = req.headers.authorization;
  if (!expected || !auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authorization required.' });
    return;
  }
  const token = auth.slice('Bearer '.length).trim();
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Invalid admin token.' });
    return;
  }
  next();
};

const mpEngine = new MudlandsMultiplayerEngine({
  dataDir: DATA_DIR,
  sessionSecret: SESSION_SECRET,
  requireAdmin: requireAdminStandalone,
});

mpEngine.mountRoutes(app, requireAdminStandalone);
app.get('/health', (_req, res) => res.json({ ok: true, service: 'mudlands-multiplayer' }));

const httpServer = http.createServer(app);
httpServer.on('upgrade', (req, socket, head) => {
  if (!mpEngine.handleUpgrade(req, socket, head)) {
    socket.destroy();
  }
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[MUDLANDS-MP] Dedicated multiplayer server listening on 0.0.0.0:${PORT}`);
});
