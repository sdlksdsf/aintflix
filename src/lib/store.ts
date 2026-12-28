// Data layer. Two backends, one interface:
//  - Postgres (when DATABASE_URL is set): real cross-device persistence.
//  - In-memory (zero-config demo): seeded demo account, resets on restart.
// Server-only module — never import from client components.
import bcrypt from "bcryptjs";
import { DEFAULT_PREFS, type CustomList, type Preferences, type RatingValue, type WatchEntry } from "./types";
import { SEED_CATALOG } from "./catalog";

export interface DbUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  dob: string;
  createdAt: string;
}

export interface UserData {
  history: WatchEntry[];
  watchlist: string[];
  ratings: Record<string, RatingValue>;
  preferences: Preferences;
  lists: CustomList[];
}

export interface AttemptState {
  count: number;
  lockedUntil: string | null;
}

export function dbMode(): "postgres" | "memory" {
  return process.env.DATABASE_URL ? "postgres" : "memory";
}

export function emptyData(): UserData {
  return { history: [], watchlist: [], ratings: {}, preferences: { ...DEFAULT_PREFS }, lists: [] };
}

function demoData(): UserData {
  const picks = [...SEED_CATALOG].filter((t) => !t.adult).sort((a, b) => b.popularity - a.popularity);
  const now = Date.now();
  const history: WatchEntry[] = picks.slice(0, 3).map((t, i) => ({
    titleId: t.id,
    positionSec: 420 + i * 530,
    durationSec: (t.runtimeMin ?? 45) * 60,
    episodeLabel: t.type === "movie" ? undefined : "S1:E2",
    updatedAt: new Date(now - (i + 1) * 3600_000).toISOString(),
    completed: false,
  }));
  return {
    history,
    watchlist: picks.slice(3, 7).map((t) => t.id),
    ratings: picks[0] ? { [picks[0].id]: "love" } : {},
    preferences: { ...DEFAULT_PREFS, onboarded: true, favoriteGenres: ["Action", "Sci-Fi", "Animation"] },
    lists: [],
  };
}

// ---------- In-memory backend ----------
interface MemDb {
  users: Map<string, DbUser>;
  byEmail: Map<string, string>;
  data: Map<string, UserData>;
  attempts: Map<string, AttemptState>;
}
const g = globalThis as unknown as { __aintflixMem?: MemDb };
function mem(): MemDb {
  if (!g.__aintflixMem) {
    const db: MemDb = { users: new Map(), byEmail: new Map(), data: new Map(), attempts: new Map() };
    const demo: DbUser = {
      id: "demo-user",
      name: "Demo Viewer",
      email: "demo@aintflix.app",
      passwordHash: bcrypt.hashSync("Demo1234!", 10),
      dob: "1998-05-14",
      createdAt: new Date().toISOString(),
    };
    db.users.set(demo.id, demo);
    db.byEmail.set(demo.email, demo.id);
    db.data.set(demo.id, demoData());
    g.__aintflixMem = db;
  }
  return g.__aintflixMem;
}

// ---------- Postgres backend ----------
type PgPool = import("pg").Pool;
const gp = globalThis as unknown as { __aintflixPool?: PgPool; __aintflixReady?: Promise<void> };
async function pool(): Promise<PgPool> {
  if (!gp.__aintflixPool) {
    const { Pool } = await import("pg");
    gp.__aintflixPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /sslmode=require|neon\.tech|supabase/.test(process.env.DATABASE_URL ?? "")
        ? { rejectUnauthorized: false }
        : undefined,
      max: 5,
    });
  }
  if (!gp.__aintflixReady) {
    gp.__aintflixReady = (async () => {
      const p = gp.__aintflixPool!;
      await p.query(`
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL, dob DATE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS watch_history (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS watchlist (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS ratings (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS custom_lists (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      `);
      // Seed demo account once so a fresh production DB is instantly explorable.
      const demoHash = bcrypt.hashSync("Demo1234!", 10);
      await p.query(
        `INSERT INTO users (id,name,email,password_hash,dob) VALUES ('demo-user','Demo Viewer','demo@aintflix.app',$1,'1998-05-14')
         ON CONFLICT (email) DO NOTHING`,
        [demoHash],
      );
    })();
  }
  await gp.__aintflixReady;
  return gp.__aintflixPool;
}

const COLLECTION_TABLE: Record<keyof UserData, string> = {
  history: "watch_history",
  watchlist: "watchlist",
  ratings: "ratings",
  preferences: "preferences",
  lists: "custom_lists",
};

function rowToUser(r: Record<string, unknown>): DbUser {
  const dob = r.dob instanceof Date ? r.dob.toISOString().slice(0, 10) : String(r.dob).slice(0, 10);
  const created = r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at);
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    passwordHash: String(r.password_hash),
    dob,
    createdAt: created,
  };
}

// ---------- Public interface ----------
export async function getUserByEmail(email: string): Promise<DbUser | null> {
  const e = email.trim().toLowerCase();
  if (dbMode() === "memory") {
    const id = mem().byEmail.get(e);
    return id ? mem().users.get(id) ?? null : null;
  }
  const p = await pool();
  const { rows } = await p.query("SELECT * FROM users WHERE email=$1", [e]);
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function getUserById(id: string): Promise<DbUser | null> {
  if (dbMode() === "memory") return mem().users.get(id) ?? null;
  const p = await pool();
  const { rows } = await p.query("SELECT * FROM users WHERE id=$1", [id]);
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function createUser(u: DbUser): Promise<void> {
  if (dbMode() === "memory") {
    mem().users.set(u.id, u);
    mem().byEmail.set(u.email, u.id);
    mem().data.set(u.id, emptyData());
    return;
  }
  const p = await pool();
  await p.query("INSERT INTO users (id,name,email,password_hash,dob,created_at) VALUES ($1,$2,$3,$4,$5,$6)", [
    u.id, u.name, u.email, u.passwordHash, u.dob, u.createdAt,
  ]);
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<DbUser, "name" | "dob" | "passwordHash">>,
): Promise<void> {
  if (dbMode() === "memory") {
    const u = mem().users.get(id);
    if (u) Object.assign(u, patch);
    return;
  }
  const p = await pool();
  if (patch.name !== undefined) await p.query("UPDATE users SET name=$1 WHERE id=$2", [patch.name, id]);
  if (patch.dob !== undefined) await p.query("UPDATE users SET dob=$1 WHERE id=$2", [patch.dob, id]);
  if (patch.passwordHash !== undefined)
    await p.query("UPDATE users SET password_hash=$1 WHERE id=$2", [patch.passwordHash, id]);
}

export async function deleteUser(id: string): Promise<void> {
  if (dbMode() === "memory") {
    const u = mem().users.get(id);
    if (u) mem().byEmail.delete(u.email);
    mem().users.delete(id);
    mem().data.delete(id);
    return;
  }
  const p = await pool();
  await p.query("DELETE FROM users WHERE id=$1", [id]); // collections cascade
}

export async function getUserData(id: string): Promise<UserData> {
  if (dbMode() === "memory") {
    if (!mem().data.has(id)) mem().data.set(id, emptyData());
    return structuredClone(mem().data.get(id)!);
  }
  const p = await pool();
  const out = emptyData();
  for (const key of Object.keys(COLLECTION_TABLE) as (keyof UserData)[]) {
    const { rows } = await p.query(`SELECT data FROM ${COLLECTION_TABLE[key]} WHERE user_id=$1`, [id]);
    if (rows[0]) {
      if (key === "preferences") out.preferences = { ...DEFAULT_PREFS, ...(rows[0].data as Preferences) };
      else (out as unknown as Record<string, unknown>)[key] = rows[0].data;
    }
  }
  if (id === "demo-user" && out.history.length === 0 && out.watchlist.length === 0) {
    const seeded = demoData();
    await saveUserData(id, seeded);
    return seeded;
  }
  return out;
}

export async function saveUserData(id: string, patch: Partial<UserData>): Promise<void> {
  if (dbMode() === "memory") {
    const cur = mem().data.get(id) ?? emptyData();
    mem().data.set(id, { ...cur, ...structuredClone(patch) });
    return;
  }
  const p = await pool();
  for (const key of Object.keys(patch) as (keyof UserData)[]) {
    const table = COLLECTION_TABLE[key];
    if (!table) continue;
    await p.query(
      `INSERT INTO ${table} (user_id,data,updated_at) VALUES ($1,$2::jsonb,now())
       ON CONFLICT (user_id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`,
      [id, JSON.stringify(patch[key])],
    );
  }
}

export async function getAttempts(key: string): Promise<AttemptState> {
  if (dbMode() === "memory") return mem().attempts.get(key) ?? { count: 0, lockedUntil: null };
  const p = await pool();
  const { rows } = await p.query("SELECT count, locked_until FROM login_attempts WHERE key=$1", [key]);
  if (!rows[0]) return { count: 0, lockedUntil: null };
  return {
    count: Number(rows[0].count),
    lockedUntil: rows[0].locked_until ? new Date(rows[0].locked_until).toISOString() : null,
  };
}

export async function setAttempts(key: string, state: AttemptState): Promise<void> {
  if (dbMode() === "memory") {
    mem().attempts.set(key, state);
    return;
  }
  const p = await pool();
  await p.query(
    `INSERT INTO login_attempts (key,count,locked_until,updated_at) VALUES ($1,$2,$3,now())
     ON CONFLICT (key) DO UPDATE SET count=EXCLUDED.count, locked_until=EXCLUDED.locked_until, updated_at=now()`,
    [key, state.count, state.lockedUntil],
  );
}
