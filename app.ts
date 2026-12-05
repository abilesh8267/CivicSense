import express from 'express';
import { getUploadedImageRecord } from '../src/db/repository.ts';
import { createApiRouter } from './routes.ts';

function isAllowedOrigin(origin: string, req: express.Request): boolean {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (process.env.APP_URL?.trim()) {
    configured.push(process.env.APP_URL.trim().replace(/\/+$/, ''));
  }
  if (process.env.VERCEL_URL?.trim()) {
    configured.push(`https://${process.env.VERCEL_URL.trim().replace(/\/+$/, '')}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    configured.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().replace(/\/+$/, '')}`);
  }

  const normalizedOrigin = origin.replace(/\/+$/, '');
  if (configured.includes(normalizedOrigin)) {
    return true;
  }

  // Allow matching the server's own host (e.g., Vercel, Cloud Run, or custom domain)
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

export function createExpressApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Origin-validated CORS for separated frontend/backend hosting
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

  // Serve verified uploaded images directly from PostgreSQL storage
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

  return app;
}
