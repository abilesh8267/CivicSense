import type { IncomingMessage, ServerResponse } from 'node:http';
import type express from 'express';
import { createExpressApp } from '../server/app.ts';

let cachedApp: express.Express | null = null;

function getApp(): express.Express {
  if (!cachedApp) {
    cachedApp = createExpressApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const app = getApp();
  return app(req as unknown as express.Request, res as unknown as express.Response);
}
