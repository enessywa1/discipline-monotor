/**
 * Standalone database heartbeat for cron / GitHub Actions.
 * Usage: DATABASE_URL=postgresql://... node scripts/heartbeat.js
 */
require('dotenv').config();
const { Pool } = require('pg');
const { recordHeartbeat } = require('../services/heartbeat');

async function main() {
    if (!process.env.DATABASE_URL) {
        console.log('⚠️  DATABASE_URL not set; skipping heartbeat.');
        return;
    }

    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000
    });

    const toPg = (sql) => {
        let i = 0;
        return sql.replace(/\?/g, () => `$${++i}`);
    };
    const pgDb = {
        run: (sql, params = []) => pool.query(toPg(sql), params),
        get: async (sql, params = []) => (await pool.query(toPg(sql), params)).rows[0]
    };

    try {
        const result = await recordHeartbeat(pgDb, true);
        console.log(`✅ Supabase heartbeat: hits=${result.hit_count} active_weeks=${result.week_count} week=${result.week}`);
    } finally {
        await pool.end();
    }
}

main().catch((err) => {
    console.error('❌ Heartbeat failed:', err.message);
    process.exitCode = 1;
});
