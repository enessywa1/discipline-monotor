/**
 * Ensures the Express session store table exists on the configured database.
 * Run once against a fresh Supabase/Postgres database:
 *     node database/create_session_table.js
 */
require('dotenv').config();
const { Pool } = require('pg');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

async function main() {
    if (process.env.DATABASE_URL) {
        const pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false }
        });
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS session (
                    sid VARCHAR NOT NULL PRIMARY KEY,
                    sess JSON NOT NULL,
                    expire TIMESTAMP(6) NOT NULL
                )
            `);
            await pool.query(`CREATE INDEX IF NOT EXISTS idx_session_expire ON session(expire)`);
            console.log('✅ Postgres session table is ready');
        } finally {
            await pool.end();
        }
        return;
    }

    const dbPath = path.resolve(__dirname, 'school_discipline.db');
    const db = new sqlite3.Database(dbPath);
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS session (
            sid VARCHAR NOT NULL PRIMARY KEY,
            sess TEXT NOT NULL,
            expire TIMESTAMP NOT NULL
        )`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_session_expire ON session(expire)`, () => {
            console.log('✅ SQLite session table is ready');
            db.close();
        });
    });
}

main().catch((err) => {
    console.error('❌ Could not create session table:', err.message);
    process.exitCode = 1;
});
