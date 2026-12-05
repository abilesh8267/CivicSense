import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { pool } from './src/db/index.ts';
import { getUploadedImageRecord } from './src/db/repository.ts';
import { createApiRouter } from './server/routes.ts';

function isAllowedOrigin(origin: string, req: express.Request): boolean {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (process.env.APP_URL?.trim()) {
    configured.push(process.env.APP_URL.trim().replace(/\/+$/, ''));
  }

  const normalizedOrigin = origin.replace(/\/+$/, '');
  if (configured.includes(normalizedOrigin)) {
    return true;
  }

  // Allow matching the server's own host (e.g., Cloud Run or custom domain)
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host');
  if (host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Origin-validated CORS for separated frontend/backend hosting (no wildcard on auth routes)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && isAllowedOrigin(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Serve verified uploaded images directly from Cloud SQL PostgreSQL storage
  app.get('/uploads/:filename', async (req, res) => {
    const { filename } = req.params;
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(404).end();
      return;
    }
    try {
      const record = await getUploadedImageRecord(filename);
      if (!record) {
        res.status(404).end();
        return;
      }
      const buffer = Buffer.from(record.dataBase64, 'base64');
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch (err) {
      console.error('Failed to serve uploaded image:', err);
      res.status(500).end();
    }
  });

  app.use('/api', createApiRouter());

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const useProdStatic =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndex));

  if (!useProdStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`CivicSense server listening on http://0.0.0.0:${port}`);
  });

  // Match Cloud Run / GCP Load Balancer idle timeouts to avoid intermittent 502s
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      pool
        .end()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start CivicSense server:', err);
  process.exit(1);
});
