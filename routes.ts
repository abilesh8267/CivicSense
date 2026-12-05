import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import multer from 'multer';
import {
  analyzeComplaintWithAI,
  evaluateDuplicatesWithAI,
  generateAnalyticsAndForecastWithAI,
} from './ai.ts';
import {
  type AuthUserDto,
  type ComplaintDto,
  createCitizenAccount,
  createClaimedAdmin,
  createSessionForUser,
  deleteSessionByToken,
  dismissDuplicatePairRecord,
  findAdminByEmail,
  findDemoCitizen,
  findFirstPasswordAdmin,
  findOrCreateEnvPasscodeAdmin,
  findUserByEmailWithPassword,
  findUserBySessionToken,
  generateNextTrackingId,
  getAllSettings,
  getComplaintWithEvents,
  getPublicComplaintsAndStats,
  getSetting,
  getUploadedImageRecord,
  getUserComplaintsWithEvents,
  insertComplaintWithEvent,
  listAllComplaints,
  listDismissedDuplicateKeys,
  listFilteredAdminComplaints,
  listOpenGeoComplaintsAll,
  listOpenGeoComplaintsByCategory,
  mergeDuplicateComplaintRecords,
  sanitizePublicComplaint,
  saveUploadedImageRecord,
  updateComplaintAiSuggestion,
  updateComplaintAndLogEvent,
  updateUserProfile,
  upsertFirebaseUser,
  upsertSettings,
} from '../src/db/repository.ts';
import { ensureSeeded, haversineMeters, verifyPassword } from '../src/db/seed.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthUserDto;
  }
}

const INITIAL_ADMIN_EMAIL = 'abilesh8267@gmail.com';

const uploadMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
}).any();

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const windowStart = now - windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > windowStart);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= windowStart)) hits.delete(k);
      }
    }
    next();
  };
}

const authRateLimit = createRateLimiter(30, 10 * 60 * 1000);
const uploadRateLimit = createRateLimiter(45, 10 * 60 * 1000);
const aiRateLimit = createRateLimiter(45, 10 * 60 * 1000);
const submitRateLimit = createRateLimiter(25, 10 * 60 * 1000);

const ALLOWED_CATEGORIES = new Set([
  'roads',
  'lighting',
  'sanitation',
  'water',
  'drainage',
  'parks',
  'traffic',
  'other',
]);

const ALLOWED_STATUSES = new Set(['pending', 'in_progress', 'resolved', 'merged']);
const ALLOWED_PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length >= 16 ? token : null;
}

async function resolveAuthUserFromToken(token: string): Promise<AuthUserDto | null> {
  // Firebase ID tokens are JWTs (contain two dots); session tokens are 64-char hex strings
  if (token.includes('.')) {
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (decoded.uid && decoded.email) {
        return await upsertFirebaseUser({
          uid: decoded.uid,
          email: decoded.email,
          name: typeof decoded.name === 'string' ? decoded.name : decoded.email.split('@')[0],
          initialAdminEmail: INITIAL_ADMIN_EMAIL,
        });
      }
    } catch {
      return null;
    }
  }
  return findUserBySessionToken(token);
}

async function ensureSeedMiddleware(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await ensureSeeded();
    next();
  } catch (err) {
    console.error('Lazy DB initialization error:', err);
    res.status(503).json({ error: 'Database service temporarily unavailable. Please retry.' });
  }
}

async function attachAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const resolved = await resolveAuthUserFromToken(token);
      if (resolved) {
        req.authUser = resolved;
      }
    }
  } catch (err) {
    console.error('Auth verification error:', err);
  }
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges are required for this action.' });
    return;
  }
  next();
}

function detectImageType(buf: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'CivicSense Municipal API',
      version: '1.0.0',
      description:
        'REST API for bilingual civic complaint reporting, AI image/NLP triage, duplicate detection, Cloud SQL PostgreSQL persistence, and municipal operations.',
    },
    servers: [{ url: baseUrl || '/' }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
    paths: {
      '/api/health': {
        get: { summary: 'Health & Cloud SQL connectivity check', responses: { '200': { description: 'OK' } } },
      },
      '/api/config/public': {
        get: { summary: 'Public municipality & capability configuration', responses: { '200': { description: 'OK' } } },
      },
      '/api/auth/register': {
        post: { summary: 'Register a citizen account', responses: { '201': { description: 'Created' } } },
      },
      '/api/auth/login': {
        post: { summary: 'Sign in with citizen email and password', responses: { '200': { description: 'OK' } } },
      },
      '/api/auth/firebase': {
        post: {
          summary: 'Exchange Firebase Google Sign-In ID token for synchronized PostgreSQL user profile',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'OK' } },
        },
      },
      '/api/auth/admin-login': {
        post: { summary: 'Sign in to municipal officer portal', responses: { '200': { description: 'OK' } } },
      },
      '/api/complaints/public': {
        get: { summary: 'List public non-PII civic complaints and summary counts', responses: { '200': { description: 'OK' } } },
      },
      '/api/complaints/track/{id}': {
        get: { summary: 'Lookup complaint status and timeline by tracking ID', responses: { '200': { description: 'OK' } } },
      },
      '/api/complaints/mine': {
        get: { summary: 'List complaints submitted by the authenticated citizen', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/complaints': {
        post: { summary: 'Submit a civic complaint with optional photo & GPS coordinates', responses: { '201': { description: 'Created' } } },
      },
      '/api/ai/classify': {
        post: { summary: 'Run live Gemini AI image analysis and NLP category classification on a draft', responses: { '200': { description: 'OK' } } },
      },
      '/api/uploads/image': {
        post: { summary: 'Upload magic-byte validated JPEG/PNG/WebP image to PostgreSQL storage', responses: { '201': { description: 'Created' } } },
      },
      '/api/geocode/reverse': {
        get: { summary: 'Reverse-geocode coordinates via Google Geocoding API proxy', responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/overview': {
        get: { summary: 'Admin KPI, category, ward hotspot, and 14-day trend overview', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/complaints': {
        get: { summary: 'Search and filter all complaints (Admin only)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/complaints/{id}': {
        patch: { summary: 'Verify AI priority, update status, and append officer timeline note', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/duplicates': {
        get: { summary: 'List spatially detected potential duplicate complaint pairs', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/duplicates/analyze': {
        post: { summary: 'Compare candidate duplicate pair using Gemini AI', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/duplicates/merge': {
        post: { summary: 'Merge confirmed duplicate ticket into primary ticket', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/ai/brief': {
        post: { summary: 'Generate bilingual Gemini executive briefing & 14-day predictive forecast', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/api/admin/settings': {
        get: { summary: 'Read municipal threshold & SLA settings', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
        put: { summary: 'Update municipal threshold & SLA settings', security: [{ BearerAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
    },
  };
}

export function createApiRouter(): Router {
  const router = express.Router();

  // API Documentation endpoints (no DB dependency needed)
  router.get('/openapi.json', (req, res) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || '';
    const baseUrl = host ? `${proto}://${host}` : '';
    res.json(buildOpenApiSpec(baseUrl));
  });

  router.get('/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>CivicSense API Reference</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;max-width:880px;margin:40px auto;padding:0 20px;color:#18181b;line-height:1.5}
    h1{font-size:1.75rem;margin-bottom:4px}
    .meta{color:#52525b;font-size:.9rem;margin-bottom:24px}
    table{width:100%;border-collapse:collapse;font-size:.9rem}
    th,td{text-align:left;padding:10px 12px;border-bottom:1px solid #e4e4e7}
    th{background:#f4f4f5;font-weight:600}
    code{background:#f5f3ff;color:#5b21b6;padding:2px 6px;border-radius:4px;font-size:.85em}
    a{color:#5b21b6}
  </style>
</head>
<body>
  <h1>CivicSense Municipal REST API</h1>
  <p class="meta">Version 1.0.0 · PostgreSQL (Cloud SQL) + Firebase Auth + Gemini AI · <a href="/api/openapi.json">OpenAPI 3.0.3 JSON</a></p>
  <table>
    <thead><tr><th>Method &amp; Endpoint</th><th>Access</th><th>Description</th></tr></thead>
    <tbody>
      <tr><td><code>GET /api/health</code></td><td>Public</td><td>Database connectivity &amp; runtime status</td></tr>
      <tr><td><code>GET /api/config/public</code></td><td>Public</td><td>Public municipal config &amp; feature availability</td></tr>
      <tr><td><code>POST /api/auth/register</code> · <code>POST /api/auth/login</code></td><td>Public</td><td>Citizen account registration &amp; email/password sign-in</td></tr>
      <tr><td><code>POST /api/auth/firebase</code></td><td>Bearer</td><td>Sync Google Sign-In Firebase ID token with PostgreSQL</td></tr>
      <tr><td><code>POST /api/auth/admin-claim</code> · <code>POST /api/auth/admin-login</code></td><td>Admin</td><td>One-time officer setup or municipal officer login</td></tr>
      <tr><td><code>GET /api/complaints/public</code> · <code>GET /api/complaints/track/:id</code></td><td>Public</td><td>Non-PII civic complaint feed &amp; tracking timeline</td></tr>
      <tr><td><code>GET /api/complaints/mine</code></td><td>Citizen</td><td>Authenticated user complaint dashboard &amp; timelines</td></tr>
      <tr><td><code>POST /api/ai/classify</code></td><td>Public</td><td>Live AI image analysis &amp; NLP category suggestion</td></tr>
      <tr><td><code>POST /api/uploads/image</code></td><td>Public</td><td>Magic-byte validated image upload stored in PostgreSQL</td></tr>
      <tr><td><code>POST /api/complaints</code></td><td>Optional Auth</td><td>Submit complaint with AI triage &amp; proximity duplicate check</td></tr>
      <tr><td><code>GET /api/admin/overview</code> · <code>/api/admin/complaints</code></td><td>Admin</td><td>Municipal KPIs, trends, and searchable complaint queue</td></tr>
      <tr><td><code>PATCH /api/admin/complaints/:id</code></td><td>Admin</td><td>Officer status update &amp; AI priority verification</td></tr>
      <tr><td><code>GET /api/admin/duplicates</code> · <code>/api/admin/duplicates/analyze</code> · <code>/merge</code></td><td>Admin</td><td>Spatial + AI duplicate verification &amp; safe ticket merge</td></tr>
      <tr><td><code>POST /api/admin/ai/brief</code></td><td>Admin</td><td>Bilingual Gemini executive summary &amp; 14-day forecast</td></tr>
      <tr><td><code>GET/PUT /api/admin/settings</code></td><td>Admin</td><td>Duplicate radius, SLA thresholds, and demo visibility</td></tr>
    </tbody>
  </table>
</body>
</html>`);
  });

  router.use(ensureSeedMiddleware);
  router.use(attachAuth);
  router.use(['/auth', '/admin'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/health', async (_req, res) => {
    try {
      await getSetting('municipality_name', 'Greater Civic Municipal Corporation');
      res.json({ status: 'ok', database: 'postgresql-connected', timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(503).json({
        status: 'degraded',
        error: err instanceof Error ? err.message : 'Database connectivity check failed.',
      });
    }
  });

  router.get('/config/public', async (_req, res) => {
    try {
      const mapsKey =
        process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || '';
      const municipalityName = await getSetting('municipality_name', 'Greater Civic Municipal Corporation');
      const showDemo = (await getSetting('show_demo_records', 'true')) === 'true';
      res.json({
        municipalityName,
        mapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '',
        mapsConfigured: Boolean(mapsKey),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        showDemoRecords: showDemo,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load configuration.' });
    }
  });

  // ── Auth Routes ────────────────────────────────────────────────────────────
  router.post('/auth/firebase', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Firebase ID token is required.' });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.uid || !decoded.email) {
        res.status(400).json({ error: 'Verified Google account must include an email address.' });
        return;
      }
      const user = await upsertFirebaseUser({
        uid: decoded.uid,
        email: decoded.email,
        name: typeof decoded.name === 'string' ? decoded.name : decoded.email.split('@')[0],
        initialAdminEmail: INITIAL_ADMIN_EMAIL,
      });
      res.json({ user });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Unable to verify Google Sign-In session.',
      });
    }
  });

  router.post('/auth/register', authRateLimit, async (req, res) => {
    const { name, email, password, phone, ward, preferredLang } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
      res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    try {
      const existing = await findUserByEmailWithPassword(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const lang = preferredLang === 'ta' ? 'ta' : 'en';
      const cleanWard = typeof ward === 'string' && ward.trim() ? ward.trim().slice(0, 80) : 'Anna Nagar (Ward 102)';
      const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 30) : '';

      const user = await createCitizenAccount({
        name: name.trim(),
        email,
        password,
        phone: cleanPhone,
        ward: cleanWard,
        preferredLang: lang,
      });

      const token = await createSessionForUser(user.id);
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  router.post('/auth/login', authRateLimit, async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    try {
      const row = await findUserByEmailWithPassword(email);
      if (!row || !row.passwordHash || !verifyPassword(password, row.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = await createSessionForUser(row.id);
      res.json({
        token,
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          ward: row.ward,
          role: row.role === 'admin' ? 'admin' : 'citizen',
          preferred_lang: row.preferredLang === 'ta' ? 'ta' : 'en',
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sign-in failed.' });
    }
  });

  router.post('/auth/demo-citizen', async (_req, res) => {
    try {
      const user = await findDemoCitizen();
      if (!user) {
        res.status(404).json({ error: 'Demo citizen profile unavailable.' });
        return;
      }
      const token = await createSessionForUser(user.id);
      res.json({ token, user });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start demo session.' });
    }
  });

  router.get('/auth/admin-status', async (_req, res) => {
    try {
      const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const adminRow = await findFirstPasswordAdmin();
      const hasPasswordAdmin = Boolean(adminRow && adminRow.passwordHash);
      res.json({
        envPasscodeConfigured,
        hasAdminAccount: hasPasswordAdmin,
        requiresSetup: !envPasscodeConfigured && !hasPasswordAdmin,
        adminEmailHint: hasPasswordAdmin ? adminRow!.email : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to check admin status.' });
    }
  });

  router.post('/auth/admin-claim', authRateLimit, async (req, res) => {
    try {
      const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const existingAdmin = await findFirstPasswordAdmin();
      if (envPasscodeConfigured || (existingAdmin && existingAdmin.passwordHash)) {
        res.status(409).json({ error: 'Administrator credentials have already been configured.' });
        return;
      }

      const { name, email, password } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Please enter an administrator display name.' });
        return;
      }
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid municipal email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
        return;
      }

      const conflict = await findUserByEmailWithPassword(email);
      if (conflict) {
        res.status(409).json({ error: 'That email is already used by an existing account. Please use a dedicated admin email or sign in with Google.' });
        return;
      }

      const user = await createClaimedAdmin({ name: name.trim(), email, password });
      const token = await createSessionForUser(user.id);
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  router.post('/auth/admin-login', authRateLimit, async (req, res) => {
    try {
      const { email, password, passcode } = req.body ?? {};
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();

      if (envPasscode) {
        const candidate = typeof passcode === 'string' ? passcode : typeof password === 'string' ? password : '';
        const a = crypto.createHash('sha256').update(candidate).digest();
        const b = crypto.createHash('sha256').update(envPasscode).digest();
        if (!candidate || !crypto.timingSafeEqual(a, b)) {
          res.status(401).json({ error: 'Invalid municipal administrator passcode.' });
          return;
        }
        const adminUser = await findOrCreateEnvPasscodeAdmin();
        const token = await createSessionForUser(adminUser.id);
        res.json({ token, user: adminUser });
        return;
      }

      if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Administrator email and password are required.' });
        return;
      }

      const row = await findAdminByEmail(email);
      if (!row || !row.passwordHash || !verifyPassword(password, row.passwordHash)) {
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }

      const token = await createSessionForUser(row.id);
      res.json({
        token,
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          ward: row.ward,
          role: 'admin',
          preferred_lang: row.preferredLang === 'ta' ? 'ta' : 'en',
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin login failed.' });
    }
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });

  router.patch('/auth/profile', requireAuth, async (req, res) => {
    try {
      const { name, phone, ward, preferred_lang } = req.body ?? {};
      const user = req.authUser!;
      const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim().slice(0, 80) : user.name;
      const nextPhone = typeof phone === 'string' ? phone.trim().slice(0, 30) : user.phone;
      const nextWard = typeof ward === 'string' && ward.trim() ? ward.trim().slice(0, 80) : user.ward;
      const nextLang = preferred_lang === 'ta' ? 'ta' : preferred_lang === 'en' ? 'en' : user.preferred_lang;

      const updated = await updateUserProfile(user.id, {
        name: nextName,
        phone: nextPhone,
        ward: nextWard,
        preferredLang: nextLang,
      });

      res.json({ user: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Profile update failed.' });
    }
  });

  router.post('/auth/logout', async (req, res) => {
    try {
      const token = extractBearerToken(req);
      if (token && !token.includes('.')) {
        await deleteSessionByToken(token);
      }
      res.json({ ok: true });
    } catch {
      res.json({ ok: true });
    }
  });

  // ── Image Upload Route (multipart/form-data or JSON dataUrl -> Cloud SQL) ─
  router.post('/uploads/image', uploadRateLimit, async (req, res) => {
    let buffer: Buffer | null = null;
    const contentType = (req.headers['content-type'] || '').toLowerCase();

    if (contentType.includes('multipart/form-data')) {
      try {
        await new Promise<void>((resolve, reject) => {
          uploadMulter(req, res, (err: unknown) => {
            if (err) reject(err);
            else resolve();
          });
        });
      } catch (err) {
        const multerCode = (err as { code?: string })?.code;
        console.error('[POST /api/uploads/image] Multipart parse failed:', multerCode || err);
        if (multerCode === 'LIMIT_FILE_SIZE' || (err instanceof Error && err.message.includes('File too large'))) {
          res.status(413).json({ error: 'Image exceeds the 4 MB upload size limit. Please choose a smaller photo.' });
          return;
        }
        res.status(400).json({ error: 'Unable to process multipart image upload. Please retry selecting the photo.' });
        return;
      }

      const files = (req as Request & { files?: Express.Multer.File[] }).files;
      const uploadedFile = Array.isArray(files) ? files[0] : undefined;
      if (!uploadedFile || !uploadedFile.buffer) {
        console.warn('[POST /api/uploads/image] Missing file buffer in multipart payload');
        res.status(400).json({ error: 'No photo file received. Please attach a JPG, JPEG, PNG, or WebP image.' });
        return;
      }
      buffer = uploadedFile.buffer;
    } else {
      const { dataUrl } = req.body ?? {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        console.warn('[POST /api/uploads/image] Invalid non-multipart payload');
        res.status(400).json({ error: 'Please provide a valid JPG, JPEG, PNG, or WebP image.' });
        return;
      }

      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        res.status(400).json({ error: 'Malformed image upload payload.' });
        return;
      }

      const base64Data = dataUrl.slice(commaIdx + 1);
      try {
        buffer = Buffer.from(base64Data, 'base64');
      } catch (err) {
        console.error('[POST /api/uploads/image] Base64 decode error:', err);
        res.status(400).json({ error: 'Failed to decode uploaded image.' });
        return;
      }
    }

    if (!buffer || buffer.length === 0) {
      console.warn('[POST /api/uploads/image] Empty image buffer');
      res.status(400).json({ error: 'Uploaded photo is empty or corrupted. Please select another image.' });
      return;
    }

    if (buffer.length > 4 * 1024 * 1024) {
      console.warn('[POST /api/uploads/image] Buffer exceeded 4 MB:', buffer.length);
      res.status(413).json({ error: 'Image exceeds the 4 MB maximum size limit.' });
      return;
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      console.warn('[POST /api/uploads/image] Unsupported magic bytes, size:', buffer.length);
      res.status(400).json({ error: 'Unsupported image format. Only JPG, JPEG, PNG, and WebP photos are accepted.' });
      return;
    }

    try {
      const filename = `${crypto.randomUUID()}.${detected.ext}`;
      await saveUploadedImageRecord({
        filename,
        mimeType: detected.mime,
        dataBase64: buffer.toString('base64'),
        sizeBytes: buffer.length,
      });

      res.status(201).json({
        imageUrl: `/uploads/${filename}`,
        mimeType: detected.mime,
        sizeBytes: buffer.length,
      });
    } catch (err) {
      console.error('[POST /api/uploads/image] Persistent database storage error:', err);
      const causeMsg = err instanceof Error && err.cause instanceof Error ? err.cause.message : '';
      const isConnErr = /connect|timeout|ECONNREFUSED|terminat/i.test(causeMsg);
      res.status(isConnErr ? 503 : 500).json({
        error: isConnErr
          ? 'Cloud image storage is temporarily unavailable. Please retry in a moment.'
          : 'Storage error while saving the uploaded photo. Please retry.',
      });
    }
  });

  // ── Live AI Image & NLP Draft Classification Helper ────────────────────────
  router.post('/ai/classify', aiRateLimit, async (req, res) => {
    const { title, description, category, ward, imageBase64, imageMimeType } = req.body ?? {};
    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 32 && typeof imageMimeType === 'string';

    if (!hasImage && cleanDesc.length < 10 && cleanTitle.length < 5) {
      res.status(400).json({ error: 'Please attach a photo or write a brief description first for AI analysis.' });
      return;
    }

    try {
      const result = await analyzeComplaintWithAI({
        title: cleanTitle || 'Uploaded civic issue photograph',
        description: cleanDesc || 'Please inspect the uploaded civic issue photo and classify the problem category and priority.',
        category: typeof category === 'string' && ALLOWED_CATEGORIES.has(category) ? category : 'other',
        ward: typeof ward === 'string' && ward.trim() ? ward.trim() : 'Municipal Ward',
        imageBase64: hasImage ? imageBase64 : undefined,
        imageMimeType: hasImage ? imageMimeType : undefined,
      });
      res.json({ analysis: result });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 502;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Unable to analyze complaint draft.',
      });
    }
  });

  // ── Server-Side Reverse Geocoding Proxy ────────────────────────────────────
  router.get('/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
      return;
    }

    const key = process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
    if (!key) {
      res.json({
        formattedAddress: `GPS Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        wardHint: null,
        source: 'coordinates',
      });
      return;
    }

    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(`${lat},${lng}`)}&key=${encodeURIComponent(key)}`;
      const response = await fetch(url);
      const data = (await response.json()) as {
        status?: string;
        results?: Array<{ formatted_address?: string; address_components?: Array<{ long_name: string; types: string[] }> }>;
      };

      if (data.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          error: 'Maps geocoding quota reached. Please enter the street address manually.',
          status: 'RESOURCE_EXHAUSTED',
        });
        return;
      }

      const first = data.results?.[0];
      if (!first?.formatted_address) {
        res.json({
          locationName: '',
          formattedAddress: `Pinned Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          wardHint: null,
          source: 'coordinates',
        });
        return;
      }

      const components = first.address_components ?? [];
      const findComponent = (types: string[]) =>
        components.find((c) => types.some((t) => c.types.includes(t)))?.long_name;

      const wardHint =
        findComponent(['sublocality_level_1', 'sublocality_level_2', 'sublocality', 'neighborhood', 'administrative_area_level_3', 'locality']) ??
        null;

      const locationName =
        findComponent(['point_of_interest', 'establishment', 'premise', 'route', 'sublocality_level_2', 'sublocality_level_1', 'neighborhood', 'locality']) ||
        first.formatted_address.split(',')[0]?.trim() ||
        '';

      res.json({
        locationName,
        formattedAddress: first.formatted_address,
        wardHint,
        source: 'geocoding_api',
      });
    } catch {
      res.json({
        locationName: '',
        formattedAddress: `Pinned Location (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        wardHint: null,
        source: 'coordinates',
      });
    }
  });

  // ── Public & Citizen Complaint Endpoints ───────────────────────────────────
  router.get('/complaints/public', async (_req, res) => {
    try {
      const showDemo = (await getSetting('show_demo_records', 'true')) === 'true';
      const data = await getPublicComplaintsAndStats(showDemo);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load public complaints.' });
    }
  });

  router.get('/complaints/track/:id', async (req, res) => {
    const trackingId = req.params.id.trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(trackingId)) {
      res.status(400).json({ error: 'Please enter a valid complaint tracking ID (e.g., CS-2026-1001).' });
      return;
    }

    try {
      const result = await getComplaintWithEvents(trackingId);
      if (!result) {
        res.status(404).json({ error: `No complaint found with tracking ID ${trackingId}.` });
        return;
      }
      res.json({
        complaint: sanitizePublicComplaint(result.complaint),
        events: result.events,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to look up tracking ID.' });
    }
  });

  router.get('/complaints/mine', requireAuth, async (req, res) => {
    try {
      const data = await getUserComplaintsWithEvents(req.authUser!.id);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load your complaints.' });
    }
  });

  router.post('/complaints', submitRateLimit, async (req, res) => {
    const {
      category,
      title,
      description,
      imageUrl,
      imageBase64ForAi,
      imageMimeTypeForAi,
      latitude,
      longitude,
      locationName,
      address,
      ward,
      reporterName,
      reporterContact,
    } = req.body ?? {};

    if (typeof category !== 'string' || !ALLOWED_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Please choose a valid civic issue category.' });
      return;
    }
    if (typeof title !== 'string' || title.trim().length < 5 || title.trim().length > 140) {
      res.status(400).json({ error: 'Please enter a short issue summary (5–140 characters).' });
      return;
    }
    if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 2000) {
      res.status(400).json({ error: 'Please describe the problem in at least 10 characters.' });
      return;
    }
    if (typeof address !== 'string' || address.trim().length < 4 || address.trim().length > 260) {
      res.status(400).json({ error: 'Please provide a street address or landmark for the issue.' });
      return;
    }

    try {
      const cleanWard = typeof ward === 'string' && ward.trim() ? ward.trim().slice(0, 80) : '';
      const cleanLat = typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : null;
      const cleanLng = typeof longitude === 'number' && Number.isFinite(longitude) ? longitude : null;
      const cleanLocationName = typeof locationName === 'string' ? locationName.trim().slice(0, 120) : '';
      const rawAddress = address.trim();
      const storedAddress =
        cleanLocationName && !rawAddress.toLowerCase().includes(cleanLocationName.toLowerCase())
          ? `${cleanLocationName}, ${rawAddress}`.slice(0, 260)
          : rawAddress.slice(0, 260);
      const safeImageUrl =
        typeof imageUrl === 'string' && (imageUrl.startsWith('/uploads/') || imageUrl === '') ? imageUrl : '';

      const user = req.authUser;
      const finalReporterName =
        user?.name || (typeof reporterName === 'string' && reporterName.trim() ? reporterName.trim().slice(0, 80) : 'Citizen Reporter');
      const finalContact =
        user?.email || (typeof reporterContact === 'string' ? reporterContact.trim().slice(0, 120) : '');

      const radiusMeters = Number(await getSetting('duplicate_radius_meters', '450')) || 450;
      let candidateDuplicateId: string | null = null;
      let candidateDuplicateScore: number | null = null;

      if (cleanLat !== null && cleanLng !== null) {
        const openSameCat = await listOpenGeoComplaintsByCategory(category);
        let bestDist = Infinity;
        for (const existing of openSameCat) {
          if (existing.latitude === null || existing.longitude === null) continue;
          const dist = haversineMeters(cleanLat, cleanLng, existing.latitude, existing.longitude);
          if (dist <= radiusMeters && dist < bestDist) {
            bestDist = dist;
            candidateDuplicateId = existing.id;
            candidateDuplicateScore = Number(Math.max(0.6, 1 - dist / (radiusMeters * 1.4)).toFixed(2));
          }
        }
      }

      let aiResult: Awaited<ReturnType<typeof analyzeComplaintWithAI>> | null = null;
      let aiError: string | null = null;
      const autoTriage = (await getSetting('auto_ai_triage', 'true')) === 'true';

      if (autoTriage) {
        try {
          let aiImageBase64 = typeof imageBase64ForAi === 'string' && imageBase64ForAi.length > 32 ? imageBase64ForAi : undefined;
          let aiImageMimeType = typeof imageMimeTypeForAi === 'string' ? imageMimeTypeForAi : undefined;
          if (!aiImageBase64 && safeImageUrl.startsWith('/uploads/')) {
            const filename = safeImageUrl.slice('/uploads/'.length);
            const imgRecord = await getUploadedImageRecord(filename);
            if (imgRecord) {
              aiImageBase64 = imgRecord.dataBase64;
              aiImageMimeType = imgRecord.mimeType;
            }
          }
          aiResult = await analyzeComplaintWithAI({
            title: title.trim(),
            description: description.trim(),
            category,
            ward: cleanWard || 'Unspecified Ward',
            imageBase64: aiImageBase64,
            imageMimeType: aiImageMimeType,
          });
        } catch (err) {
          aiError = err instanceof Error ? err.message : 'AI triage unavailable at submission time.';
        }
      }

      const trackingId = await generateNextTrackingId();
      const now = new Date().toISOString();
      const initialPriority = aiResult?.recommendedPriority ?? 'medium';
      const initialNote = aiResult
        ? `Complaint logged. Preliminary AI priority (${aiResult.recommendedPriority}) queued for municipal officer verification.`
        : 'Complaint submitted and queued for municipal officer review.';

      const created = await insertComplaintWithEvent(
        {
          id: trackingId,
          userId: user?.id ?? null,
          reporterName: finalReporterName,
          reporterContact: finalContact,
          category,
          title: title.trim(),
          description: description.trim(),
          imageUrl: safeImageUrl,
          latitude: cleanLat,
          longitude: cleanLng,
          address: storedAddress,
          ward: cleanWard,
          status: 'pending',
          priority: initialPriority,
          aiRecommendedPriority: aiResult?.recommendedPriority ?? null,
          aiSummary: aiResult?.summary ?? null,
          aiDepartment: aiResult?.suggestedDepartment ?? null,
          aiReasoning: aiResult?.reasoning ?? null,
          aiConfidence: aiResult?.confidence ?? null,
          aiReviewedByAdmin: 0,
          duplicateOfId: candidateDuplicateId,
          duplicateScore: candidateDuplicateScore,
          isDemo: 0,
          createdAt: now,
          updatedAt: now,
        },
        initialNote,
        finalReporterName
      );

      res.status(201).json({
        complaint: sanitizePublicComplaint(created.complaint),
        events: created.events,
        aiError,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save complaint.' });
    }
  });

  // ── Admin Dashboard & Operations Routes ────────────────────────────────────
  router.get('/admin/overview', requireAdmin, async (req, res) => {
    try {
      const showDemoSetting = (await getSetting('show_demo_records', 'true')) === 'true';
      const includeDemo = req.query.includeDemo !== 'false' && showDemoSetting;
      const rows = await listAllComplaints(includeDemo);

      const kpis = {
        total: rows.length,
        pending: rows.filter((r) => r.status === 'pending').length,
        inProgress: rows.filter((r) => r.status === 'in_progress').length,
        resolved: rows.filter((r) => r.status === 'resolved').length,
        merged: rows.filter((r) => r.status === 'merged').length,
        criticalHighOpen: rows.filter(
          (r) => (r.priority === 'critical' || r.priority === 'high') && (r.status === 'pending' || r.status === 'in_progress')
        ).length,
        unreviewedAi: rows.filter(
          (r) => r.ai_recommended_priority !== null && r.ai_reviewed_by_admin === 0 && r.status !== 'merged'
        ).length,
        duplicatePairs: 0,
        liveCount: rows.filter((r) => r.is_demo === 0).length,
        demoCount: rows.filter((r) => r.is_demo === 1).length,
      };

      const catAcc: Record<string, { category: string; count: number; openCount: number }> = {};
      const wardAcc: Record<
        string,
        { ward: string; count: number; openCount: number; latSum: number; lngSum: number; geoCount: number }
      > = {};

      for (const r of rows) {
        if (!catAcc[r.category]) {
          catAcc[r.category] = { category: r.category, count: 0, openCount: 0 };
        }
        catAcc[r.category].count++;
        if (r.status === 'pending' || r.status === 'in_progress') {
          catAcc[r.category].openCount++;
        }

        if (!wardAcc[r.ward]) {
          wardAcc[r.ward] = { ward: r.ward, count: 0, openCount: 0, latSum: 0, lngSum: 0, geoCount: 0 };
        }
        wardAcc[r.ward].count++;
        if (r.status === 'pending' || r.status === 'in_progress') {
          wardAcc[r.ward].openCount++;
        }
        if (r.latitude !== null && r.longitude !== null) {
          wardAcc[r.ward].latSum += r.latitude;
          wardAcc[r.ward].lngSum += r.longitude;
          wardAcc[r.ward].geoCount++;
        }
      }

      const categoryCounts = Object.values(catAcc).sort((a, b) => b.count - a.count);
      const wardCounts = Object.values(wardAcc)
        .map((w) => ({
          ward: w.ward,
          count: w.count,
          openCount: w.openCount,
          avgLat: w.geoCount > 0 ? w.latSum / w.geoCount : null,
          avgLng: w.geoCount > 0 ? w.lngSum / w.geoCount : null,
        }))
        .sort((a, b) => b.openCount - a.openCount || b.count - a.count);

      const dailyTrend: Array<{ date: string; label: string; submitted: number; resolved: number }> = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400 * 1000);
        const isoDay = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const submitted = rows.filter((r) => r.created_at.slice(0, 10) === isoDay).length;
        const resolved = rows.filter((r) => r.status === 'resolved' && r.updated_at.slice(0, 10) === isoDay).length;
        dailyTrend.push({ date: isoDay, label, submitted, resolved });
      }

      const radiusMeters = Number(await getSetting('duplicate_radius_meters', '450')) || 450;
      const openGeo = await listOpenGeoComplaintsAll(includeDemo);
      const dismissed = await listDismissedDuplicateKeys();
      let duplicatePairCount = 0;
      for (let i = 0; i < openGeo.length; i++) {
        for (let j = i + 1; j < openGeo.length; j++) {
          if (openGeo[i].category !== openGeo[j].category) continue;
          const pairKey = [openGeo[i].id, openGeo[j].id].sort().join('::');
          if (dismissed.has(pairKey)) continue;
          const dist = haversineMeters(
            openGeo[i].latitude!,
            openGeo[i].longitude!,
            openGeo[j].latitude!,
            openGeo[j].longitude!
          );
          if (dist <= radiusMeters) duplicatePairCount++;
        }
      }
      kpis.duplicatePairs = duplicatePairCount;

      res.json({ kpis, categoryCounts, wardCounts, dailyTrend });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load dashboard overview.' });
    }
  });

  router.get('/admin/complaints', requireAdmin, async (req, res) => {
    try {
      const { search = '', status = 'all', priority = 'all', category = 'all', source = 'all' } = req.query;
      const complaintsList = await listFilteredAdminComplaints({
        search: typeof search === 'string' ? search : undefined,
        status: typeof status === 'string' && ALLOWED_STATUSES.has(status) ? status : 'all',
        priority: typeof priority === 'string' && ALLOWED_PRIORITIES.has(priority) ? priority : 'all',
        category: typeof category === 'string' && ALLOWED_CATEGORIES.has(category) ? category : 'all',
        source: typeof source === 'string' ? source : 'all',
      });
      res.json({ complaints: complaintsList });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load complaints.' });
    }
  });

  router.get('/admin/complaints/:id', requireAdmin, async (req, res) => {
    try {
      const result = await getComplaintWithEvents(req.params.id);
      if (!result) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load complaint.' });
    }
  });

  router.patch('/admin/complaints/:id', requireAdmin, async (req, res) => {
    try {
      const current = await getComplaintWithEvents(req.params.id);
      if (!current) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      const existing = current.complaint;
      const { status, priority, aiReviewed, note, department } = req.body ?? {};
      const nextStatus = typeof status === 'string' && ALLOWED_STATUSES.has(status) ? status : existing.status;
      const nextPriority =
        typeof priority === 'string' && ALLOWED_PRIORITIES.has(priority) ? priority : existing.priority;
      const nextReviewed =
        typeof aiReviewed === 'boolean' ? (aiReviewed ? 1 : 0) : existing.ai_reviewed_by_admin;
      const nextDept =
        typeof department === 'string' && department.trim()
          ? department.trim().slice(0, 120)
          : existing.ai_department;

      const statusChanged = nextStatus !== existing.status;
      const priorityChanged = nextPriority !== existing.priority;
      const cleanNote =
        typeof note === 'string' && note.trim()
          ? note.trim().slice(0, 400)
          : statusChanged
            ? `Status updated from ${existing.status} to ${nextStatus}.`
            : priorityChanged
              ? `Priority confirmed as ${nextPriority} after officer review.`
              : 'Administrator review logged.';

      const result = await updateComplaintAndLogEvent({
        id: existing.id,
        nextStatus,
        nextPriority,
        nextReviewed,
        nextDept,
        note: cleanNote,
        actorName: req.authUser!.name,
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update complaint.' });
    }
  });

  router.post('/admin/complaints/:id/ai-triage', requireAdmin, async (req, res) => {
    try {
      const current = await getComplaintWithEvents(req.params.id);
      if (!current) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      const existing = current.complaint;
      const result = await analyzeComplaintWithAI({
        title: existing.title,
        description: existing.description,
        category: existing.category,
        ward: existing.ward,
      });

      const updated = await updateComplaintAiSuggestion({
        id: existing.id,
        recommendedPriority: result.recommendedPriority,
        summary: result.summary,
        suggestedDepartment: result.suggestedDepartment,
        reasoning: result.reasoning,
        confidence: result.confidence,
      });

      res.json({ complaint: updated, aiResult: result });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 502;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Unable to run AI complaint triage.',
      });
    }
  });

  // ── Duplicate Detection & Verification ─────────────────────────────────────
  router.get('/admin/duplicates', requireAdmin, async (_req, res) => {
    try {
      const radiusMeters = Number(await getSetting('duplicate_radius_meters', '450')) || 450;
      const openRows = await listOpenGeoComplaintsAll(true);
      const dismissed = await listDismissedDuplicateKeys();

      const pairs: Array<{
        pairKey: string;
        distanceMeters: number;
        estimatedScore: number;
        primary: ComplaintDto;
        candidate: ComplaintDto;
      }> = [];

      for (let i = 0; i < openRows.length; i++) {
        for (let j = i + 1; j < openRows.length; j++) {
          const a = openRows[i];
          const b = openRows[j];
          if (a.category !== b.category) continue;
          const pairKey = [a.id, b.id].sort().join('::');
          if (dismissed.has(pairKey)) continue;
          const dist = haversineMeters(a.latitude!, a.longitude!, b.latitude!, b.longitude!);
          if (dist <= radiusMeters) {
            const score =
              typeof b.duplicate_score === 'number'
                ? b.duplicate_score
                : Number(Math.max(0.55, 1 - dist / (radiusMeters * 1.5)).toFixed(2));
            pairs.push({
              pairKey,
              distanceMeters: dist,
              estimatedScore: score,
              primary: a,
              candidate: b,
            });
          }
        }
      }

      pairs.sort((x, y) => y.estimatedScore - x.estimatedScore);
      res.json({ pairs, radiusMeters });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to scan duplicate pairs.' });
    }
  });

  router.post('/admin/duplicates/analyze', requireAdmin, async (req, res) => {
    try {
      const { primaryId, candidateId } = req.body ?? {};
      const primaryRes = await getComplaintWithEvents(String(primaryId ?? ''));
      const candidateRes = await getComplaintWithEvents(String(candidateId ?? ''));

      if (!primaryRes || !candidateRes) {
        res.status(404).json({ error: 'Both complaint records are required for comparison.' });
        return;
      }

      const primary = primaryRes.complaint;
      const candidate = candidateRes.complaint;
      const dist =
        primary.latitude !== null &&
        primary.longitude !== null &&
        candidate.latitude !== null &&
        candidate.longitude !== null
          ? haversineMeters(primary.latitude, primary.longitude, candidate.latitude, candidate.longitude)
          : 0;

      const analysis = await evaluateDuplicatesWithAI({
        primary: {
          id: primary.id,
          category: primary.category,
          title: primary.title,
          description: primary.description,
          address: primary.address,
        },
        candidate: {
          id: candidate.id,
          category: candidate.category,
          title: candidate.title,
          description: candidate.description,
          address: candidate.address,
        },
        distanceMeters: dist,
      });
      res.json({ analysis, distanceMeters: dist });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 502;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Unable to evaluate duplicate similarity.',
      });
    }
  });

  router.post('/admin/duplicates/merge', requireAdmin, async (req, res) => {
    const { primaryId, duplicateId } = req.body ?? {};
    if (typeof primaryId !== 'string' || typeof duplicateId !== 'string' || primaryId === duplicateId) {
      res.status(400).json({ error: 'Two distinct complaint IDs are required to merge.' });
      return;
    }

    try {
      const primary = await getComplaintWithEvents(primaryId);
      const dup = await getComplaintWithEvents(duplicateId);
      if (!primary || !dup) {
        res.status(404).json({ error: 'Complaint record not found.' });
        return;
      }

      await mergeDuplicateComplaintRecords({
        primaryId: primary.complaint.id,
        primaryStatus: primary.complaint.status,
        duplicateId: dup.complaint.id,
        actorName: req.authUser!.name,
      });

      res.json({ ok: true, primaryId: primary.complaint.id, duplicateId: dup.complaint.id });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to merge duplicate complaints.' });
    }
  });

  router.post('/admin/duplicates/dismiss', requireAdmin, async (req, res) => {
    const { primaryId, candidateId } = req.body ?? {};
    if (typeof primaryId !== 'string' || typeof candidateId !== 'string') {
      res.status(400).json({ error: 'Complaint IDs are required.' });
      return;
    }

    try {
      const pairKey = [primaryId, candidateId].sort().join('::');
      await dismissDuplicatePairRecord(pairKey, req.authUser!.name);
      res.json({ ok: true, pairKey });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to dismiss duplicate pair.' });
    }
  });

  // ── Admin AI Analytics & Forecasting ───────────────────────────────────────
  router.post('/admin/ai/brief', requireAdmin, async (_req, res) => {
    try {
      const rows = await listAllComplaints(true);
      const catAcc: Record<string, { category: string; count: number; openCount: number }> = {};
      const wardAcc: Record<string, { ward: string; count: number; openCount: number }> = {};

      for (const r of rows) {
        if (!catAcc[r.category]) catAcc[r.category] = { category: r.category, count: 0, openCount: 0 };
        catAcc[r.category].count++;
        if (r.status === 'pending' || r.status === 'in_progress') catAcc[r.category].openCount++;

        if (!wardAcc[r.ward]) wardAcc[r.ward] = { ward: r.ward, count: 0, openCount: 0 };
        wardAcc[r.ward].count++;
        if (r.status === 'pending' || r.status === 'in_progress') wardAcc[r.ward].openCount++;
      }

      const dailyTrend: Array<{ date: string; submitted: number; resolved: number }> = [];
      for (let i = 13; i >= 0; i--) {
        const isoDay = new Date(Date.now() - i * 86400 * 1000).toISOString().slice(0, 10);
        dailyTrend.push({
          date: isoDay,
          submitted: rows.filter((r) => r.created_at.slice(0, 10) === isoDay).length,
          resolved: rows.filter((r) => r.status === 'resolved' && r.updated_at.slice(0, 10) === isoDay).length,
        });
      }

      const brief = await generateAnalyticsAndForecastWithAI({
        total: rows.length,
        liveCount: rows.filter((r) => r.is_demo === 0).length,
        demoCount: rows.filter((r) => r.is_demo === 1).length,
        pending: rows.filter((r) => r.status === 'pending').length,
        inProgress: rows.filter((r) => r.status === 'in_progress').length,
        resolved: rows.filter((r) => r.status === 'resolved').length,
        criticalHighOpen: rows.filter(
          (r) => (r.priority === 'critical' || r.priority === 'high') && (r.status === 'pending' || r.status === 'in_progress')
        ).length,
        categoryCounts: Object.values(catAcc).sort((a, b) => b.count - a.count),
        wardCounts: Object.values(wardAcc).sort((a, b) => b.openCount - a.openCount),
        dailyTrend,
      });

      res.json({ brief, generatedAt: new Date().toISOString() });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode || 502;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Unable to generate AI analytics brief.',
      });
    }
  });

  // ── Admin Settings ─────────────────────────────────────────────────────────
  router.get('/admin/settings', requireAdmin, async (_req, res) => {
    try {
      const settingsMap = await getAllSettings();
      res.json({ settings: settingsMap });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load settings.' });
    }
  });

  router.put('/admin/settings', requireAdmin, async (req, res) => {
    const allowedKeys = new Set([
      'municipality_name',
      'auto_ai_triage',
      'duplicate_radius_meters',
      'sla_critical_hours',
      'sla_high_hours',
      'sla_medium_hours',
      'sla_low_hours',
      'show_demo_records',
    ]);
    const updates = req.body?.settings;
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }

    try {
      const pairs: Array<{ key: string; value: string }> = [];
      for (const [k, v] of Object.entries(updates as Record<string, unknown>)) {
        if (allowedKeys.has(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
          pairs.push({ key: k, value: String(v).slice(0, 120) });
        }
      }
      const settingsMap = await upsertSettings(pairs);
      res.json({ settings: settingsMap });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save settings.' });
    }
  });

  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}
