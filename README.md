# School Discipline Department Admin System

A professional, centralized web application designed to manage school discipline, staff tasks, and student performance reporting.

## 🚀 System Overview

This system serves as a digital hub for the Discipline Department, replacing manual paperwork with real-time data entry, automated reporting, and role-based performance tracking.

## 🛠️ Core Features

### 1. Unified Dashboard
- **Real-time Stats**: Track "Cases Today", "Pending Tasks", and "Staff Active" at a glance.
- **Announcement Feed**: Instant access to the latest administrative updates.
- **Auto-Refresh**: Statistics and announcements update automatically every 30 seconds.

### 2. Digital Discipline Records
- **Discipline Form**: A standardized form for recording student incidents, accessible to all staff members.
- **Unified Student Search**: Look up a student's history across all record types (Statements and Reports).
- **Incident History**: Chronological view of a student's past behavior with exact timestamps for better accountability.

### 3. Task Management
- **Assignment**: Admins can assign specific tasks to staff members.
- **Tracking**: Staff can update task status (Pending, In Progress, Completed).
- **Notifications**: System popups notify staff immediately when a new task is assigned.

### 4. Weekly Performance Reports
- **7-Day Window**: Automatically generates a 1-week summary of all school activity.
- **Incident Summary**: Real-time tallying of offence types (e.g., Late, Noise, Bullying).
- **Staff Grading**: Ranks Patron and Matron performance based on hygiene, discipline, and time management.
- **Printable/Exportable**: Designed for professional printing to PDF or exporting to Excel.

### 5. Staff Management
- **Role-Based Access**: Specialized views for Discipline Masters (Admins) vs. Patrons/Matrons.
- **Activity Log**: Admins can monitor which staff members are currently active in the system.

### 6. Student Tracking & Watchlist
- **Chronic Cases**: A dedicated watchlist for students with frequent discipline issues.
- **Improvement Tracker**: Record and monitor students showing positive behavioral changes.
- **Role-Based Security**: Only Discipline Masters can remove students from these lists.

## 🔐 User Roles & Permissions

| Role | Permissions |
| :--- | :--- |
| **Admin / Discipline Master** | Full access: User management, all reports, task assignment, and announcements. |
| **Principal / Director** | High-level overview, posting announcements, and report viewing. |
| **Patron / Matron** | Record discipline incidents, manage assigned tasks, and view performance standings. |

## 💻 Technical Stack

- **Backend**: Node.js with Express and Socket.IO.
- **Database**: Supabase PostgreSQL in production (`DATABASE_URL` set), with SQLite3 as an automatic local fallback.
- **Frontend**: Vanilla JavaScript (ES6+), Semantic HTML5, and Modern CSS Variables.
- **Icons**: Boxicons (locally hosted for **Offline Support**).
- **PWA & Notifications**: Service worker offline precache, installable manifest icons, and Web Push (VAPID).
- **Styles**: Custom premium dark green theme with "glassmorphism" and "capsule" UI elements.
- **Performance**:
    - **Gzip Compression**: Reduced network latency and fast page loads.
    - **Database Indexing**: Search and reporting queries optimized for scale.
    - **Persistent Sessions**: Database-backed session store (`session` table in Postgres via `connect-pg-simple`).

## ⚙️ How to Run Locally

1. **Install Dependencies**:
   ```bash
   npm install
   ```
2. **Configure Environment** (optional — without `DATABASE_URL` the app uses local SQLite):
   ```bash
   cp .env.example .env
   ```
   Generate Web Push keys with `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`.
3. **Setup Database**:
   ```bash
   # SQLite (local)
   node database/maintenance/setup.js

   # Or Supabase PostgreSQL (production)
   node database/maintenance/setup-postgres.js
   # To only ensure the session store table exists:
   node database/create_session_table.js
   ```
4. **Start the Server**:
   ```bash
   npm start
   ```
5. **Access**: Open `http://localhost:3000` in your browser.

## 🚀 Deployment

Deployment configs are included for **Vercel** (`vercel.json`), **Render** (`render.yaml`), and **Railway / generic Node hosts** (`Procfile`). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full walkthrough.

Required production environment variables: `DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV=production`, plus Supabase and VAPID keys for Auth/Web Push. Run the Postgres setup script (or `database/migration.sql`) once against your Supabase database before first login.

### Keeping Supabase Active
Supabase free-tier projects pause after 7 days with no database activity. The app includes a keep-alive system that writes to the `app_heartbeat` table (tracking total hits and active weeks):
- `.github/workflows/keep-alive.yml` runs **every 2 days**, even when nobody visits the site. Add `DATABASE_URL` as a repository secret (**Settings → Secrets and variables → Actions**) for a direct database ping; otherwise it falls back to calling `https://mydisciplinerecords.vercel.app/api/heartbeat`.
- `server.js` pings the database on startup and every 12 hours while the server runs.
- `public/js/pwa.js` pings `/api/heartbeat` once per day per browser.
- Run `node scripts/heartbeat.js` manually at any time to test or force a heartbeat.

## 📂 Project Structure

- `/public`: Frontend assets (HTML, CSS, JS, Images, service worker, manifest, local Boxicons).
- `/routes`: Server-side API logic.
- `/database`: SQLite/Postgres connection, schema (`migration.sql`), migrations, seeds, and maintenance scripts.
- `/services`: Background services (notifications/push).
- `/utils`: Shared utilities.
- `/docs`: Documentation, changelog, and deployment guide.

---
**Developed for the Discipline Department.**
