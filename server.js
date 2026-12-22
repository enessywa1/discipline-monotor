require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
// db is the sqlite3 instance
const db = require('./database/db');
const helmet = require('helmet');
const session = require('express-session');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { recordHeartbeat } = require('./services/heartbeat');

const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

function ensureNotificationSchema() {
    const tableSql = `
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL DEFAULT 'Notification',
            message TEXT NOT NULL,
            type TEXT DEFAULT 'info',
            link TEXT,
            is_read INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `;

    const pushSql = `
        CREATE TABLE IF NOT EXISTS push_subscriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            endpoint TEXT NOT NULL UNIQUE,
            p256dh TEXT NOT NULL,
            auth TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `;

    const ensureColumn = async (tableName, columnName, columnDef, alterSql) => {
        try {
            if (db.isPostgres) {
                const result = await db.get(
                    `SELECT column_name
                     FROM information_schema.columns
                     WHERE table_name = ? AND column_name = ?`,
                    [tableName, columnName]
                );

                if (!result) {
                    await db.run(alterSql);
                    console.log(`✅ Added ${tableName}.${columnName}`);
                }
                return;
            }

            const columns = await db.all(`PRAGMA table_info(${tableName})`);
            const exists = Array.isArray(columns) && columns.some((col) => col.name === columnName);

            if (!exists) {
                await db.run(alterSql);
                console.log(`✅ Added ${tableName}.${columnName}`);
            }
        } catch (error) {
            console.warn(`⚠️ Could not verify ${tableName}.${columnName}:`, error.message);
        }
    };

    db.run(tableSql, (err) => {
        if (err) {
            console.error('❌ Error creating notifications table:', err.message);
        } else {
            console.log('✅ notifications table ready');
        }
    });

    db.run(pushSql, (err) => {
        if (err) {
            console.error('❌ Error creating push_subscriptions table:', err.message);
        } else {
            console.log('✅ push_subscriptions table ready');
        }
    });

    if (db.isPostgres) {
        db.run('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title TEXT DEFAULT \'Notification\'', (err) => {
            if (err) console.error('❌ Error ensuring notifications.title:', err.message);
        });
        db.run('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT', (err) => {
            if (err) console.error('❌ Error ensuring notifications.link:', err.message);
        });
    } else {
        ensureColumn('notifications', 'title', 'TEXT DEFAULT \'Notification\'', "ALTER TABLE notifications ADD COLUMN title TEXT DEFAULT 'Notification'");
        ensureColumn('notifications', 'link', 'TEXT', 'ALTER TABLE notifications ADD COLUMN link TEXT');
    }
}

const PORT = process.env.PORT || 3000;
const SERVER_BOOT_TIME = Date.now();

// Share io instance with routes
app.use((req, res, next) => {
    req.io = io;
    next();
});

// Socket.io Connection
if (io) {
    io.on('connection', (socket) => {
        console.log('New client connected');
        socket.on('disconnect', () => {
            console.log('Client disconnected');
        });
    });
}

// ... Middleware ... 

// --- Middleware Pipeline ---
app.use(helmet({ contentSecurityPolicy: false })); // Security Headers
app.use(compression());                            // Gzip Compression
app.use(cors());                                   // Cross-Origin Support
app.use(bodyParser.json({ limit: '10mb' }));       // JSON Parser
app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: '1d',
    etag: true
}));

app.set('etag', 'strong');
app.set('trust proxy', 1); // Trust proxy for rate limiting (Render/Vercel)


// Session Configuration
const sessionConfig = {
    secret: process.env.SESSION_SECRET || 'fallback_secret_not_for_production',
    resave: false,
    saveUninitialized: false,
    proxy: true, // Required for secure cookies on Vercel/Render
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24 // 24 hours
    }
};

// Use Postgres for sessions in production
if (db.isPostgres) {
    const PgSession = require('connect-pg-simple')(session);
    const pgStore = new PgSession({
        pool: db, // Use the existing pool from supabase.js
        tableName: 'session',
        createTableIfMissing: true, // Ensure the session store exists on fresh Postgres deployments
        errorLog: console.error
    });
    
    // Catch session fetch errors so they don't crash the incoming API routes entirely
    pgStore.on('error', function(error) {
        console.error('⚠️ Session error:', error.message);
    });

    sessionConfig.store = pgStore;
}

app.use(session(sessionConfig));

// Rate Limiting (Login)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // Limit each IP to 10 login requests per window
    message: { error: "Too many login attempts, please try again after 15 minutes" }
});

const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: { error: "Too many registration attempts, please try again later" }
});

// Keep-Alive Heartbeat: any ping (cron, browser, monitoring) keeps Supabase active
const heartbeatLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 10,
    message: { error: "Too many heartbeat requests" }
});

app.get('/api/heartbeat', heartbeatLimiter, async (req, res) => {
    try {
        const result = await recordHeartbeat(db, db.isPostgres);
        res.json({ success: true, ...result });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Periodic heartbeat while this server process is running (keeps DB active even with no visitors)
if (require.main === module) {
    recordHeartbeat(db, db.isPostgres)
        .then((r) => console.log(`💓 Database heartbeat ready (hits=${r.hit_count}, weeks=${r.week_count})`))
        .catch((err) => console.warn('⚠️ Initial heartbeat failed:', err.message));

    const heartbeatTimer = setInterval(() => {
        recordHeartbeat(db, db.isPostgres).catch((err) => {
            console.warn('⚠️ Periodic heartbeat failed:', err.message);
        });
    }, 12 * 60 * 60 * 1000); // every 12 hours
    heartbeatTimer.unref();
}

// Database Connection
// Already imported at top

// Import Routes
const tasksRoutes = require('./routes/tasks');
const disciplineRoutes = require('./routes/discipline');
const usersRoutes = require('./routes/users');
const reportsRoutes = require('./routes/reports');
const announcementsRoutes = require('./routes/announcements');
const notificationsRoutes = require('./routes/notifications');
const detentionsRoutes = require('./routes/detentions');
const suspensionsRoutes = require('./routes/suspensions');
const studentsRoutes = require('./routes/students');
const pushRoutes = require('./routes/push');
const settingsRoutes = require('./routes/settings');

// Mount Routes
app.use('/api/tasks', tasksRoutes);
app.use('/api/discipline', disciplineRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/announcements', announcementsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/detentions', detentionsRoutes);
app.use('/api/suspensions', suspensionsRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/settings', settingsRoutes);

// Diagnostic Route
app.get('/api/debug', async (req, res) => {
    try {
        const dbStatus = await db.get('SELECT 1 as connected');
        const userCount = await db.get('SELECT count(*) as count FROM users');
        res.json({
            status: 'online',
            postgres: db.isPostgres,
            db_connected: !!dbStatus,
            user_count: userCount ? userCount.count : 0,
            session_store: sessionConfig.store ? 'postgres' : 'memory',
            node_env: process.env.NODE_ENV
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Auth Route
app.post('/api/register', registrationLimiter, async (req, res) => {
    const fullName = typeof req.body.full_name === 'string' ? req.body.full_name.trim() : '';
    const allocation = typeof req.body.allocation === 'string' ? req.body.allocation.trim() : '';
    const phoneNumber = typeof req.body.phone_number === 'string' ? req.body.phone_number.trim() : '';
    const username = typeof req.body.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password.trim() : '';
    const allowedRoles = {
        teacher: 'Teacher',
        patron: 'Patron',
        matron: 'Matron'
    };
    const role = typeof req.body.role === 'string' ? allowedRoles[req.body.role.trim().toLowerCase()] : null;

    if (!fullName || !allocation || !phoneNumber || !username || !password || !role) {
        return res.status(400).json({ success: false, error: "All fields are required, and the role must be Teacher, Patron, or Matron." });
    }

    if (fullName.length > 100 || allocation.length > 100 || phoneNumber.length > 30 ||
        !/^[a-z0-9._-]{3,32}$/.test(username) || Buffer.byteLength(password, 'utf8') < 8 ||
        Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({ success: false, error: "Please check the field lengths and password requirements." });
    }

    try {
        const existingUser = await db.get('SELECT id FROM users WHERE LOWER(username) = ?', [username]);
        if (existingUser) {
            return res.status(409).json({ success: false, error: "Username already exists. Please choose another." });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const insertSql = 'INSERT INTO users (username, password_hash, role, full_name, allocation, phone_number) VALUES (?, ?, ?, ?, ?, ?)';
        const insertParams = [username, passwordHash, role, fullName, allocation, phoneNumber];
        let userId;
        if (db.isPostgres) {
            const result = await db.run(insertSql, insertParams);
            userId = result.rows[0].id;
        } else {
            userId = await new Promise((resolve, reject) => {
                db.run(insertSql, insertParams, function (err) {
                    if (err) return reject(err);
                    resolve(this.lastID);
                });
            });
        }

        const { supabaseAdmin } = require('./database/supabase');
        if (supabaseAdmin) {
            const { data, error } = await supabaseAdmin.auth.admin.createUser({
                email: `${username}@system.local`,
                password,
                email_confirm: true,
                user_metadata: { username, full_name: fullName, role }
            });
            if (error) {
                console.error("⚠️ Supabase Sync Error (Registration):", error.message);
            } else if (data.user) {
                await db.run('UPDATE users SET supabase_id = ? WHERE id = ?', [data.user.id, userId]);
            }
        }

        return res.status(201).json({ success: true, username });
    } catch (err) {
        if ((err.message && err.message.includes('UNIQUE')) || err.code === '23505') {
            return res.status(409).json({ success: false, error: "Username already exists. Please choose another." });
        }
        console.error("❌ Registration Error:", err);
        return res.status(500).json({ success: false, error: "Unable to create account right now. Please try again." });
    }
});

app.post('/api/login', loginLimiter, async (req, res) => {
    let { username, password } = req.body;
    const { supabaseAuth, supabaseAdmin } = require('./database/supabase');

    // input normalization
    username = (username || '').trim().toLowerCase();
    password = (password || '').trim();

    console.log(`🔑 Login attempt for: ${username}`);

    const loginTimeout = setTimeout(() => {
        if (!res.headersSent) {
            console.error(`🕒 Login timed out for: ${username}`);
            res.status(504).json({ error: "Login request timed out. Please try again." });
        }
    }, 15000);

    res.on('finish', () => {
        clearTimeout(loginTimeout);
    });

    try {
        const localUser = await db.get('SELECT * FROM users WHERE LOWER(username) = ?', [username]);

        if (!localUser) {
            console.log(`❌ Login failed: User '${username}' not found.`);
            return res.status(401).json({ success: false, message: "Invalid credentials" });
        }

        // 1. Try Supabase Auth first
        if (supabaseAuth) {
            try {
                const sanitizedUsername = username.replace(/\s+/g, '_');
                const email = localUser.email || `${sanitizedUsername}@system.local`;

                const { data, error } = await supabaseAuth.auth.signInWithPassword({
                    email: email,
                    password: password,
                });

                if (data && data.user) {
                    console.log(`✅ Supabase login successful for: ${username}`);
                    req.session.user = {
                        id: localUser.id,
                        username: localUser.username,
                        role: localUser.role,
                        full_name: localUser.full_name,
                        allocation: localUser.allocation,
                        supabase_id: data.user.id
                    };

                    await db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [localUser.id]);
                    return res.json({ success: true, user: req.session.user });
                }

                if (error) {
                    console.warn(`⚠️ Supabase Auth failed for ${username}: ${error.message}. Falling back to local...`);
                }
            } catch (supaErr) {
                console.error("❌ Supabase Auth Exception:", supaErr.message);
            }
        }

        // 2. Fallback to local database authentication
        const match = await bcrypt.compare(password, localUser.password_hash);

        if (match) {
            console.log(`✅ Login successful (Local) for: ${username}`);
            req.session.user = {
                id: localUser.id,
                username: localUser.username,
                role: localUser.role,
                full_name: localUser.full_name,
                allocation: localUser.allocation,
                supabase_id: localUser.supabase_id
            };

            await db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [localUser.id]);

            // 3. Just-in-Time Password Sync
            if (supabaseAuth && localUser.supabase_id && supabaseAdmin) {
                // Run sync in background so as not to block this response
                supabaseAdmin.auth.admin.updateUserById(localUser.supabase_id, { password: password })
                    .then(() => console.log(`🔄 JIT password sync done for: ${username}`))
                    .catch(e => console.error("⚠️ JIT sync error:", e.message));
            }

            return res.json({ success: true, user: req.session.user });
        } else {
            console.log(`❌ Login failed: Incorrect password for '${username}'`);
            return res.status(401).json({ success: false, message: "Invalid credentials" });
        }

    } catch (err) {
        console.error("🔥 Crash in login route:", err);
        if (!res.headersSent) {
            res.status(500).json({
                success: false,
                error: "Internal server error during login",
                debug: err.message // Temporarily expose for troubleshooting
            });
        }
    }
});

// Fallback to index.html for SPA feel
app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    } else {
        res.status(404).json({ error: "API not found" });
    }
});


if (require.main === module || process.env.NODE_ENV !== 'production') {
    server.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

module.exports = app;
