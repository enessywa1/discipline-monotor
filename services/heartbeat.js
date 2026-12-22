/**
 * Shared keep-alive heartbeat logic.
 * Writes to the `app_heartbeat` single-row counter so the database sees
 * regular activity (prevents Supabase free-tier projects from pausing).
 *
 * @param {object} db   - sqlite3-style db (run/get) or a pg-compatible wrapper
 * @param {boolean} isPostgres - true for PostgreSQL/Supabase
 * @returns {Promise<{hit_count:number, week_count:number, week:string}>}
 */
function getIsoWeekKey(date = new Date()) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    // Thursday of the current ISO week determines the ISO year
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

async function recordHeartbeat(db, isPostgres = false) {
    const weekKey = getIsoWeekKey();
    const nowSql = isPostgres ? 'NOW()' : 'CURRENT_TIMESTAMP';

    if (isPostgres) {
        await db.run(`
            INSERT INTO app_heartbeat (id, hit_count, week_count, last_week, last_seen, created_at)
            VALUES (1, 0, 0, NULL, NOW(), NOW())
            ON CONFLICT (id) DO NOTHING RETURNING id
        `);
    } else {
        await db.run(`
            INSERT OR IGNORE INTO app_heartbeat (id, hit_count, week_count, last_week, last_seen, created_at)
            VALUES (1, 0, 0, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
    }

    const row = await db.get('SELECT hit_count, week_count, last_week FROM app_heartbeat WHERE id = ?', [1]);
    const hitCount = (Number(row && row.hit_count) || 0) + 1;
    const weekCount = (Number(row && row.week_count) || 0) + (row && row.last_week === weekKey ? 0 : 1);

    await db.run(
        `UPDATE app_heartbeat SET hit_count = ?, week_count = ?, last_week = ?, last_seen = ${nowSql} WHERE id = ?`,
        [hitCount, weekCount, weekKey, 1]
    );

    return { hit_count: hitCount, week_count: weekCount, week: weekKey };
}

module.exports = { getIsoWeekKey, recordHeartbeat };
