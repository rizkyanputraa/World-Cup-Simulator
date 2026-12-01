import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  advanceSimulationDay,
  createInitialTournamentState,
  executeAllQualificationDraws,
  executeQualificationDrawStep,
  executeWorldCupDrawStep,
  simulateMatchesForCurrentDay,
  startRound1VisualRedraw,
} from './src/engine/qualificationSystem.ts';
import type { Confederation, Match, NotificationItem, RankingSnapshot, TournamentState } from './src/engine/types.ts';

const PORT = Number(process.env.PORT) || 3000;
function resolveDataDir(): string {
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'worldcup2026-data');
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}
const DATA_DIR = resolveDataDir();
const DB_PATH = path.join(DATA_DIR, 'worldcup2026.db');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

function resolveFirebaseProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      return parsed.projectId;
    }
  } catch {
    // Ignore missing config at startup if unused
  }
  return undefined;
}

function getFirebaseAdminApp(): FirebaseAdminApp | null {
  const projectId = resolveFirebaseProjectId();
  if (!projectId) return null;
  if (getApps().length > 0) return getApp();
  return initializeApp({ projectId });
}

const db = new DatabaseSync(DB_PATH);

// Upgrade legacy un-scoped tables cleanly if upgrading from pre-auth schema
const metaCols = db.prepare('PRAGMA table_info(tournament_meta)').all() as Array<{ name: string }>;
if (metaCols.length > 0 && !metaCols.some((c) => c.name === 'user_id')) {
  db.exec(`
    DROP TABLE IF EXISTS tournament_meta;
    DROP TABLE IF EXISTS match_history;
    DROP TABLE IF EXISTS ranking_snapshots;
    DROP TABLE IF EXISTS notifications;
  `);
}

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS tournament_meta (
    user_id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS match_history (
    user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    sim_day INTEGER NOT NULL,
    stage TEXT NOT NULL,
    confederation TEXT,
    round_name TEXT NOT NULL,
    home_team_id TEXT NOT NULL,
    away_team_id TEXT NOT NULL,
    home_score INTEGER NOT NULL,
    away_score INTEGER NOT NULL,
    home_penalties INTEGER,
    away_penalties INTEGER,
    winner_id TEXT,
    home_delta REAL NOT NULL,
    away_delta REAL NOT NULL,
    motm_player TEXT,
    events_json TEXT NOT NULL,
    played_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_match_history_user_day ON match_history(user_id, sim_day DESC);
  CREATE INDEX IF NOT EXISTS idx_match_history_teams ON match_history(user_id, home_team_id, away_team_id);

  CREATE TABLE IF NOT EXISTS ranking_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    sim_day INTEGER NOT NULL,
    team_id TEXT NOT NULL,
    rank_pos INTEGER NOT NULL,
    fifa_points REAL NOT NULL,
    delta REAL NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_snapshots_user_team ON ranking_snapshots(user_id, team_id, sim_day);

  CREATE TABLE IF NOT EXISTS notifications (
    user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    sim_day INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, id)
  );
`);

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  authTokenHash?: string;
}

const insertMetaStmt = db.prepare(`
  INSERT INTO tournament_meta (user_id, state_json, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at
`);

const insertMatchStmt = db.prepare(`
  INSERT OR REPLACE INTO match_history (
    user_id, id, sim_day, stage, confederation, round_name,
    home_team_id, away_team_id, home_score, away_score,
    home_penalties, away_penalties, winner_id,
    home_delta, away_delta, motm_player, events_json, played_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertSnapshotStmt = db.prepare(`
  INSERT INTO ranking_snapshots (user_id, sim_day, team_id, rank_pos, fifa_points, delta)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const insertNotifStmt = db.prepare(`
  INSERT OR REPLACE INTO notifications (user_id, id, sim_day, title, message, category, created_at, read)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(rawToken).digest('hex');
}

function createUserSession(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt,
    new Date().toISOString()
  );
  return rawToken;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }

  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 32) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: string; name: string; email: string; expires_at: number } | undefined;

  if (!row || row.expires_at < Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Sesi login telah berakhir. Silakan masuk kembali.' });
    return;
  }

  req.authUser = { id: row.id, name: row.name, email: row.email };
  req.authTokenHash = tokenHash;
  next();
}

function loadOrCreateState(userId: string): TournamentState {
  const row = db.prepare('SELECT state_json FROM tournament_meta WHERE user_id = ?').get(userId) as
    | { state_json: string }
    | undefined;
  if (row?.state_json) {
    const parsed = JSON.parse(row.state_json) as TournamentState;
    if (
      Array.isArray(parsed.pendingQualDraws) &&
      (!parsed.matches[0] || typeof parsed.matches[0].matchDate === 'string')
    ) {
      return parsed;
    }
  }

  const { state, initialSnapshots } = createInitialTournamentState();
  db.exec('BEGIN');
  try {
    insertMetaStmt.run(userId, JSON.stringify(state), new Date().toISOString());
    for (const snap of initialSnapshots) {
      insertSnapshotStmt.run(userId, snap.simDay, snap.teamId, snap.rank, snap.fifaPoints, snap.delta);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return state;
}

function persistChanges(
  userId: string,
  state: TournamentState,
  simulatedMatches: Match[],
  snapshots: RankingSnapshot[],
  notifications: NotificationItem[]
): void {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    insertMetaStmt.run(userId, JSON.stringify(state), now);

    for (const m of simulatedMatches) {
      insertMatchStmt.run(
        userId,
        m.id,
        m.simDay,
        m.stage,
        m.confederation ?? null,
        m.roundName,
        m.homeTeamId,
        m.awayTeamId,
        m.homeScore ?? 0,
        m.awayScore ?? 0,
        m.homePenalties ?? null,
        m.awayPenalties ?? null,
        m.winnerId ?? null,
        m.homePointsDelta,
        m.awayPointsDelta,
        m.motmPlayerName ?? null,
        JSON.stringify(m.events ?? []),
        now
      );
    }

    for (const s of snapshots) {
      insertSnapshotStmt.run(userId, s.simDay, s.teamId, s.rank, s.fifaPoints, s.delta);
    }

    for (const n of notifications) {
      insertNotifStmt.run(userId, n.id, n.simDay, n.title, n.message, n.category, n.createdAt, n.read ? 1 : 0);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function getRecentNotifications(userId: string, limit = 60): NotificationItem[] {
  const rows = db
    .prepare(
      'SELECT id, sim_day, title, message, category, created_at, read FROM notifications WHERE user_id = ? ORDER BY sim_day DESC, rowid DESC LIMIT ?'
    )
    .all(userId, limit) as Array<{
    id: string;
    sim_day: number;
    title: string;
    message: string;
    category: NotificationItem['category'];
    created_at: string;
    read: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    simDay: r.sim_day,
    title: r.title,
    message: r.message,
    category: r.category,
    createdAt: r.created_at,
    read: r.read === 1,
  }));
}

function getDbStats(userId: string) {
  const matchCountRow = db.prepare('SELECT COUNT(*) as cnt FROM match_history WHERE user_id = ?').get(userId) as {
    cnt: number;
  };
  const snapCountRow = db.prepare('SELECT COUNT(*) as cnt FROM ranking_snapshots WHERE user_id = ?').get(userId) as {
    cnt: number;
  };
  return {
    totalStoredMatches: matchCountRow?.cnt ?? 0,
    totalRankingSnapshots: snapCountRow?.cnt ?? 0,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Public Auth Routes
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = (req.body ?? {}) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Nama, email, dan kata sandi harus diisi.' });
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = normalizeEmail(email);

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Nama lengkap harus 2 sampai 80 karakter.' });
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi minimal 8 karakter dan maksimal 128 karakter.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'Email ini sudah terdaftar. Silakan masuk dengan akun Anda.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    db.prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      userId,
      cleanName,
      cleanEmail,
      passwordHash,
      new Date().toISOString()
    );

    const token = createUserSession(userId);
    res.status(201).json({
      token,
      user: { id: userId, name: cleanName, email: cleanEmail },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const cleanEmail = normalizeEmail(email);
    if (!isValidEmail(cleanEmail) || password.length === 0 || password.length > 128) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?')
      .get(cleanEmail) as { id: string; name: string; email: string; password_hash: string } | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    const token = createUserSession(userRow.id);
    res.json({
      token,
      user: { id: userRow.id, name: userRow.name, email: userRow.email },
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const { idToken } = (req.body ?? {}) as { idToken?: unknown };
    if (typeof idToken !== 'string' || idToken.trim().length < 20) {
      res.status(400).json({ error: 'Token Google tidak valid.' });
      return;
    }

    const adminApp = getFirebaseAdminApp();
    if (!adminApp) {
      res.status(503).json({ error: 'Konfigurasi autentikasi Google belum tersedia di server.' });
      return;
    }

    try {
      const decoded = await getAuth(adminApp).verifyIdToken(idToken);
      const rawEmail = decoded.email;
      if (!rawEmail || decoded.email_verified !== true) {
        res.status(403).json({ error: 'Akun Google harus memiliki alamat email terverifikasi.' });
        return;
      }

      const cleanEmail = normalizeEmail(rawEmail);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Format email akun Google tidak valid.' });
        return;
      }

      const displayName =
        typeof decoded.name === 'string' && decoded.name.trim().length >= 2
          ? decoded.name.trim().slice(0, 80)
          : cleanEmail.split('@')[0].slice(0, 80);

      let userRow = db
        .prepare('SELECT id, name, email FROM users WHERE email = ?')
        .get(cleanEmail) as { id: string; name: string; email: string } | undefined;

      if (!userRow) {
        const userId = `usr_${crypto.randomUUID()}`;
        db.prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
          userId,
          displayName,
          cleanEmail,
          'FIREBASE_GOOGLE_AUTH',
          new Date().toISOString()
        );
        userRow = { id: userId, name: displayName, email: cleanEmail };
      } else if (displayName && userRow.name !== displayName && userRow.name === cleanEmail.split('@')[0]) {
        db.prepare('UPDATE users SET name = ? WHERE id = ?').run(displayName, userRow.id);
        userRow = { ...userRow, name: displayName };
      }

      const token = createUserSession(userRow.id);
      res.json({
        token,
        user: { id: userRow.id, name: userRow.name, email: userRow.email },
      });
    } catch {
      res.status(401).json({ error: 'Verifikasi masuk dengan Google gagal atau sesi telah kedaluwarsa.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.authTokenHash);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Protected Simulation Routes (strictly scoped per authenticated user)
  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const state = loadOrCreateState(userId);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state, notifications, dbStats });
  });

  app.post('/api/simulate-day', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { matchId } = (req.body ?? {}) as { matchId?: string };
    const current = loadOrCreateState(userId);
    const { nextState, simulatedMatches, newNotifications } = simulateMatchesForCurrentDay(current, {
      matchId,
    });
    persistChanges(userId, nextState, simulatedMatches, [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, simulatedMatches, newNotifications, notifications, dbStats });
  });

  app.post('/api/advance-day', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = loadOrCreateState(userId);
    let working = current;
    let simMatches: Match[] = [];
    let simNotifs: NotificationItem[] = [];
    if (!working.dayMatchesCompleted && working.matches.some((m) => !m.played && m.simDay === working.currentDay)) {
      const simRes = simulateMatchesForCurrentDay(working);
      working = simRes.nextState;
      simMatches = simRes.simulatedMatches;
      simNotifs = simRes.newNotifications;
    }

    const { nextState, snapshots, newNotifications } = advanceSimulationDay(working);
    const allNotifs = [...newNotifications, ...simNotifs];
    persistChanges(userId, nextState, simMatches, snapshots, allNotifs);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, snapshots, newNotifications: allNotifs, notifications, dbStats });
  });

  app.post('/api/fast-forward', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { mode = 'DAYS', days = 5 } = (req.body ?? {}) as {
      mode?: 'TO_WORLD_CUP_DRAW' | 'TO_FINAL' | 'DAYS';
      days?: number;
    };
    let working = loadOrCreateState(userId);
    const allMatches: Match[] = [];
    const allSnapshots: RankingSnapshot[] = [];
    const allNotifs: NotificationItem[] = [];
    let steps = 0;
    const maxSteps = mode === 'DAYS' ? Math.min(30, Math.max(1, days)) : 240;

    while (steps < maxSteps) {
      if (mode === 'TO_WORLD_CUP_DRAW' && working.phase !== 'QUALIFICATION') break;
      if (mode === 'TO_FINAL' && working.phase === 'COMPLETED') break;
      if (working.phase === 'WC_DRAW_READY' || working.phase === 'WC_DRAW_IN_PROGRESS' || working.phase === 'COMPLETED') {
        break;
      }

      while (working.pendingQualDraws.length > 0) {
        const nextDraw = working.pendingQualDraws[0];
        const drawRes = executeQualificationDrawStep(working, nextDraw.id, true);
        working = drawRes.nextState;
        allNotifs.push(...drawRes.newNotifications);
      }

      const simRes = simulateMatchesForCurrentDay(working);
      working = simRes.nextState;
      allMatches.push(...simRes.simulatedMatches);

      const advRes = advanceSimulationDay(working);
      working = advRes.nextState;
      allSnapshots.push(...advRes.snapshots);

      while (working.pendingQualDraws.length > 0) {
        const nextDraw = working.pendingQualDraws[0];
        const drawRes = executeQualificationDrawStep(working, nextDraw.id, true);
        working = drawRes.nextState;
        allNotifs.push(...drawRes.newNotifications);
      }

      allNotifs.push(
        ...advRes.newNotifications,
        ...simRes.newNotifications.filter((n) => n.category === 'CHAMPION' || n.title.includes('Indonesia'))
      );
      steps++;
    }

    persistChanges(userId, working, allMatches, allSnapshots, allNotifs.slice(0, 40));
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({
      state: working,
      daysSimulated: steps,
      matchesSimulated: allMatches.length,
      newNotifications: allNotifs.slice(0, 10),
      notifications,
      dbStats,
    });
  });

  app.post('/api/qual-draw/start-round1', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { confederation } = (req.body ?? {}) as { confederation?: Confederation };
    const current = loadOrCreateState(userId);
    const nextState = confederation ? startRound1VisualRedraw(current, confederation) : current;
    persistChanges(userId, nextState, [], [], []);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications: [], notifications, dbStats });
  });

  app.post('/api/qual-draw/step', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { drawId } = (req.body ?? {}) as { drawId?: string };
    const current = loadOrCreateState(userId);
    const targetId = drawId ?? current.pendingQualDraws[0]?.id ?? '';
    const { nextState, newNotifications } = executeQualificationDrawStep(current, targetId, false);
    persistChanges(userId, nextState, [], [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications, notifications, dbStats });
  });

  app.post('/api/qual-draw/complete', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { drawId } = (req.body ?? {}) as { drawId?: string };
    const current = loadOrCreateState(userId);
    const targetId = drawId ?? current.pendingQualDraws[0]?.id ?? '';
    const { nextState, newNotifications } = executeQualificationDrawStep(current, targetId, true);
    persistChanges(userId, nextState, [], [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications, notifications, dbStats });
  });

  app.post('/api/qual-draw/complete-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = loadOrCreateState(userId);
    const { nextState, newNotifications } = executeAllQualificationDraws(current);
    persistChanges(userId, nextState, [], [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications, notifications, dbStats });
  });

  app.post('/api/draw/step', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = loadOrCreateState(userId);
    const { nextState, newNotifications } = executeWorldCupDrawStep(current, false);
    persistChanges(userId, nextState, [], [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications, notifications, dbStats });
  });

  app.post('/api/draw/complete', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = loadOrCreateState(userId);
    const { nextState, newNotifications } = executeWorldCupDrawStep(current, true);
    persistChanges(userId, nextState, [], [], newNotifications);
    const notifications = getRecentNotifications(userId);
    const dbStats = getDbStats(userId);
    res.json({ state: nextState, newNotifications, notifications, dbStats });
  });

  app.get('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { teamId, confederation, stage, simDay, limit = '100' } = req.query as Record<string, string | undefined>;
    const lim = Math.min(300, Math.max(10, Number(limit) || 100));

    const clauses: string[] = ['user_id = ?'];
    const params: Array<string | number> = [userId];

    if (teamId) {
      clauses.push('(home_team_id = ? OR away_team_id = ?)');
      params.push(teamId, teamId);
    }
    if (confederation && confederation !== 'ALL') {
      clauses.push('confederation = ?');
      params.push(confederation);
    }
    if (stage && stage !== 'ALL') {
      clauses.push('stage = ?');
      params.push(stage);
    }
    if (simDay && simDay !== 'ALL' && Number.isFinite(Number(simDay))) {
      clauses.push('sim_day = ?');
      params.push(Number(simDay));
    }

    const where = `WHERE ${clauses.join(' AND ')}`;
    const rows = db
      .prepare(`SELECT * FROM match_history ${where} ORDER BY sim_day DESC, rowid DESC LIMIT ?`)
      .all(...params, lim);

    let teamSnapshots: Array<{ sim_day: number; rank_pos: number; fifa_points: number; delta: number }> = [];
    if (teamId) {
      teamSnapshots = db
        .prepare(
          'SELECT sim_day, rank_pos, fifa_points, delta FROM ranking_snapshots WHERE user_id = ? AND team_id = ? ORDER BY sim_day ASC'
        )
        .all(userId, teamId) as Array<{ sim_day: number; rank_pos: number; fifa_points: number; delta: number }>;
    }

    res.json({ matches: rows, teamSnapshots });
  });

  app.post('/api/notifications/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0').run(userId);
    const notifications = getRecentNotifications(userId);
    res.json({ notifications });
  });

  app.post('/api/reset', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const { state, initialSnapshots } = createInitialTournamentState();
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM match_history WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM ranking_snapshots WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);
      insertMetaStmt.run(userId, JSON.stringify(state), new Date().toISOString());
      for (const snap of initialSnapshots) {
        insertSnapshotStmt.run(userId, snap.simDay, snap.teamId, snap.rank, snap.fifaPoints, snap.delta);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const dbStats = getDbStats(userId);
    res.json({ state, notifications: [], dbStats });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
