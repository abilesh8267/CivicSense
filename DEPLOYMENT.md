# CivicSense Production Deployment Guide

CivicSense is a full-stack bilingual (English & Tamil) civic complaint management platform built with React, Vite, Tailwind CSS, Express, Drizzle ORM, Cloud SQL for PostgreSQL, Firebase Authentication (Google Sign-In), Google Maps Platform, and Gemini AI.

---

## Architecture Overview

- **Frontend**: React 19 + Vite SPA (`src/`)
- **Backend API**: Node.js + Express (`server.ts`, `server/routes.ts`, `server/ai.ts`) on port `3000` (or `PORT` env var)
- **Database & Image Persistence**: Cloud SQL for PostgreSQL (`src/db/schema.ts`, `src/db/repository.ts`, `src/db/seed.ts`)
- **Authentication**: Firebase Auth Google Sign-In (`firebase-applet-config.json`) + `scrypt` / SHA-256 session tokens
- **API Reference**: `GET /api/docs` (HTML reference) and `GET /api/openapi.json` (OpenAPI 3.0.3 schema)

---

## Option 1: Unified Deployment on Google AI Studio / Cloud Run (Recommended)

This repository is already provisioned with **Cloud SQL for PostgreSQL** (`ai-studio-b0e5385f` in `asia-southeast1`) and **Firebase Google Sign-In** (`inlaid-seeker-tg33w`).

1. Ensure the build compiles cleanly:
   ```bash
   npm run build
   ```
2. Click **Share / Publish** in AI Studio to deploy the shared public Cloud Run service URL.
3. Verify the published URL by opening `/api/health` and `/api/docs`.

---

## Option 2: GitHub + Render (Backend) + Vercel (Frontend)

### 1. Push Source Code to GitHub

```bash
git init
git add .
git commit -m "Initial CivicSense full-stack release"
git branch -M main
git remote add origin https://github.com/<your-username>/civicsense.git
git push -u origin main
```

*(Ensure `.env` and `dist/` remain excluded via `.gitignore`.)*

### 2. Deploy Backend to Render

1. Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repository (or use `render.yaml` Blueprint).
2. Configure:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set Environment Variables on Render:
   - `NODE_ENV=production`
   - `GEMINI_API_KEY=<your-gemini-api-key>`
   - `GOOGLE_MAPS_API_KEY=<your-server-geocoding-key>`
   - `VITE_GOOGLE_MAPS_API_KEY=<your-maps-browser-key>`
   - `SQL_HOST=<postgresql-host-or-ip>`
   - `SQL_USER=<postgresql-user>`
   - `SQL_PASSWORD=<postgresql-password>`
   - `SQL_DB_NAME=<postgresql-database-name>`
   - `ALLOWED_ORIGINS=https://<your-vercel-app>.vercel.app`
   - `ADMIN_PASSCODE=<optional-strong-officer-passcode>`
4. Push schema to PostgreSQL (first time only):
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```

### 3. Deploy Frontend to Vercel

1. Import the same GitHub repository in [Vercel](https://vercel.com) (`vercel.json` is included for SPA routing).
2. Set Environment Variables in Vercel Project Settings:
   - `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com`
   - `VITE_GOOGLE_MAPS_API_KEY=<your-maps-browser-key>`
3. Deploy and add your Vercel domain (`https://<your-vercel-app>.vercel.app`) to:
   - Render `ALLOWED_ORIGINS`
   - Firebase Console -> Authentication -> Settings -> **Authorized domains**
   - Google Cloud Console -> APIs & Services -> Credentials -> **HTTP referrers** on your Maps browser key.
