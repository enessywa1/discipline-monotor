# Deployment Guide

This guide explains how to deploy the **Discipline Department Web** application to Render or Railway with Supabase PostgreSQL.

## Prerequisites

1. A [Supabase](https://supabase.com) account with a project created
2. A [Render](https://render.com) or [Railway](https://railway.app) account

## Step 1: Get Your Supabase Connection String

1. Go to your Supabase project dashboard
2. Navigate to **Settings** → **Database**
3. Scroll down to **Connection String** → **URI**
4. Copy the connection string (it looks like: `postgresql://postgres:[YOUR-PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres`)
5. Replace `[YOUR-PASSWORD]` with your actual database password

## Step 2: Set Up Your Database Schema

The application will automatically create tables on first run. However, you need to seed initial users.

### Option A: Run Setup Script Locally with Supabase

```bash
# Set your DATABASE_URL temporarily
export DATABASE_URL="your-supabase-connection-string"

# Run the setup script
node database/setup.js
```

### Option B: Manual SQL Setup

Run this SQL in your Supabase SQL Editor to create the initial admin user:

For the complete schema, run `database/migration.sql` in the Supabase SQL Editor. The minimum tables required for login are:

```sql
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    full_name TEXT NOT NULL,
    allocation TEXT,
    phone_number TEXT,
    supabase_id UUID,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS session (
    sid VARCHAR NOT NULL PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session(expire);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
);

CREATE TABLE IF NOT EXISTS app_heartbeat (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    hit_count INTEGER NOT NULL DEFAULT 0,
    week_count INTEGER NOT NULL DEFAULT 0,
    last_week TEXT,
    last_seen TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
```

Alternatively, run `node database/maintenance/setup-postgres.js` locally with `DATABASE_URL` pointed at Supabase to create all tables and seed default users.

## Step 3: Deploy to Render

### 3.1 Create a New Web Service

1. Go to [Render Dashboard](https://dashboard.render.com)
2. Click **New** → **Web Service**
3. Connect your GitHub repository
4. Configure the service:
   - **Name**: `discipline-department-web`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`

### 3.2 Set Environment Variables

In the **Environment** section, add these variables:

| Key | Value |
|-----|-------|
| `DATABASE_URL` | Your Supabase connection string |
| `SESSION_SECRET` | A long random string (e.g., generate with `openssl rand -base64 32`) |
| `NODE_ENV` | `production` |

### 3.3 Deploy

Click **Create Web Service**. Render will automatically deploy your application.

## Step 4: Deploy to Railway (Alternative)

### 4.1 Create a New Project

1. Go to [Railway Dashboard](https://railway.app)
2. Click **New Project** → **Deploy from GitHub repo**
3. Select your repository

### 4.2 Set Environment Variables

In the **Variables** tab, add:

```
DATABASE_URL=your-supabase-connection-string
SESSION_SECRET=your-long-random-string
NODE_ENV=production
```

### 4.3 Deploy

Railway will automatically deploy your application.

## Step 5: Verify Deployment

1. Visit your deployed URL (e.g., `https://your-app.onrender.com`)
2. Log in with:
   - **Username**: `admin`
   - **Password**: `admin123`
3. Change the default password immediately!

## Environment Variables Reference

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `DATABASE_URL` | Yes (production) | PostgreSQL connection string from Supabase | `postgresql://postgres:...` |
| `SESSION_SECRET` | Yes | Secret key for session encryption | `a_very_secure_random_string` |
| `NODE_ENV` | No | Environment mode | `production` or `development` |
| `PORT` | No | Port to run on (auto-set by Render/Railway) | `3000` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | No | Supabase Auth integration | From Project Settings → API |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | No | Web Push notifications (generate with `npx web-push generate-vapid-keys`) | — |

## Keeping Supabase From Pausing (Free Tier)

Free Supabase projects are paused after 7 days of inactivity. This repo includes an automatic keep-alive that updates the `app_heartbeat` counter table:

- **GitHub Actions** (`.github/workflows/keep-alive.yml`) runs every 2 days via cron. For a direct database ping, add `DATABASE_URL` under **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**. Without that secret, the workflow calls `https://mydisciplinerecords.vercel.app/api/heartbeat` instead.
- **Server**: `server.js` writes a heartbeat at startup and every 12 hours while running.
- **Browser**: `public/js/pwa.js` calls `/api/heartbeat` once per day per device.
- **Manual test**: `node scripts/heartbeat.js` prints `hits` and `active_weeks`.

Note: GitHub may disable scheduled workflows after 60 days with no repository activity — check **Actions → Keep Supabase Database Active** occasionally and re-enable if needed.

## Local Development

For local development, the app automatically uses SQLite:

```bash
# Install dependencies
npm install

# Start the server
npm start
```

The app will use `database/school_discipline.db` for local SQLite storage.

## Troubleshooting

### Database Connection Errors

- Verify your `DATABASE_URL` is correct
- Ensure your Supabase project is active
- Check that your database password is correct in the connection string

### Login Issues

- Make sure you've run the setup script or manually created the admin user
- Username is case-insensitive: `admin`, `Admin`, `ADMIN` all work
- Default password is `admin123`

### Port Binding Errors

- Render/Railway automatically set the `PORT` environment variable
- Don't manually set `PORT` in production

## Security Recommendations

1. **Change Default Password**: Immediately change the `admin` password after first login
2. **Use Strong SESSION_SECRET**: Generate a cryptographically secure random string
3. **Enable HTTPS**: Both Render and Railway provide free SSL certificates
4. **Regular Backups**: Set up automatic backups in Supabase

## Support

For issues or questions, check the logs in your Render/Railway dashboard.
