// Data layer. Two backends, one interface:
//  - Postgres (when DATABASE_URL is set): real cross-device persistence.
//  - In-memory (zero-config demo): seeded demo account, resets on restart.
// Server-only module — never import from client components.
import bcrypt from "bcryptjs";
import { DEFAULT_PREFS, type CustomList, type Preferences, type RatingValue, type Title, type WatchEntry } from "./types";
import { SEED_CATALOG } from "./catalog";
import { normalizeEtag } from "./blob-etag";
export { normalizeEtag } from "./blob-etag";

export interface DbUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  dob: string;
  createdAt: string;
  /** Absent on pre-verification records = grandfathered verified. */
  emailVerified?: boolean;
  verificationTokenHash?: string | null;
  verificationExpiresAt?: string | null;
  verificationSentAt?: string | null;
}
export function normalizeUser(u: DbUser): DbUser {
  return { ...u, emailVerified: u.emailVerified ?? true };
}

export interface UserData {
  history: WatchEntry[];
  watchlist: string[];
  ratings: Record<string, RatingValue>;
  preferences: Preferences;
  lists: CustomList[];
  /** Sanitized snapshots for saved title ids (see types.sanitizeTitleSnapshot). */
  titleSnapshots: Record<string, Title>;
}

export interface AttemptState {
  count: number;
  lockedUntil: string | null;
}

export function dbMode(): "postgres" | "blob" | "memory" {
  if (process.env.DATABASE_URL) return "postgres";
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "memory";
}

export function emptyData(): UserData {
  return { history: [], watchlist: [], ratings: {}, preferences: { ...DEFAULT_PREFS }, lists: [], titleSnapshots: {} };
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
    titleSnapshots: Object.fromEntries(picks.slice(0, 7).map((t) => [t.id, t])),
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
      createdAt: new Date().toISOString(), emailVerified: true,
    };
    db.users.set(demo.id, demo);
    db.byEmail.set(demo.email, demo.id);
    db.data.set(demo.id, demoData());
    g.__aintflixMem = db;
  }
  return g.__aintflixMem;
}


// ---------- Vercel Blob backend ----------
// One private JSON document holds the whole DB. Writes are serialized per
// instance (mutex), always re-read fresh (useCache:false) before mutating,
// and use ETag conditional writes (ifMatch) with one retry, so concurrent
// instances cannot silently clobber each other. Reads use a <=2s cache.
// Limitation: whole-document writes grow with user count — move to Postgres
// (DATABASE_URL) when traffic/users grow.
export interface DbDoc {
  version: 1;
  users: DbUser[];
  data: Record<string, UserData>;
  attempts: Record<string, AttemptState>;
}
const BLOB_PATH = "aintflix/db.json";

export function seedDoc(): DbDoc {
  const demo: DbUser = {
    id: "demo-user", name: "Demo Viewer", email: "demo@aintflix.app",
    passwordHash: bcrypt.hashSync("Demo1234!", 10),
    dob: "1998-05-14", createdAt: new Date().toISOString(), emailVerified: true,
  };
  return { version: 1, users: [demo], data: { [demo.id]: demoData() }, attempts: {} };
}
export function parseDoc(text: string): DbDoc {
  const raw = JSON.parse(text) as Partial<DbDoc>;
  if (!raw || !Array.isArray(raw.users) || typeof raw.data !== "object" || raw.data === null) {
    throw new Error("AintFlix blob DB document is malformed");
  }
  return { version: 1, users: raw.users.map(normalizeUser), data: raw.data, attempts: raw.attempts ?? {} };
}
export function serializeDoc(doc: DbDoc): string { return JSON.stringify(doc); }

const gb = globalThis as unknown as {
  __aintflixBlobCache?: { doc: DbDoc; etag: string | null; at: number };
  __aintflixBlobQueue?: Promise<unknown>;
};

async function blobReadFresh(): Promise<{ doc: DbDoc; etag: string | null }> {
  const { get } = await import("@vercel/blob");
  let result;
  try {
    result = await get(BLOB_PATH, { access: "private", useCache: false });
  } catch (err) {
    // Real failure (auth/network/service): never fall through to creating an
    // empty DB, which would overwrite existing accounts.
    console.error("[AintFlix] Blob DB read failed:", err instanceof Error ? err.message : err);
    throw err;
  }
  if (!result || result.statusCode !== 200 || !result.stream) {
    // Not found: first run — create + seed.
    const doc = seedDoc();
    const { put } = await import("@vercel/blob");
    try {
      const written = await put(BLOB_PATH, serializeDoc(doc), {
        access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: false,
      });
      gb.__aintflixBlobCache = { doc, etag: written.etag ?? null, at: Date.now() };
      return { doc, etag: written.etag ?? null };
    } catch {
      // Another instance created it first — read theirs.
      const again = await get(BLOB_PATH, { access: "private", useCache: false });
      if (again && again.statusCode === 200 && again.stream) {
        const doc2 = parseDoc(await new Response(again.stream).text());
        gb.__aintflixBlobCache = { doc: doc2, etag: again.blob.etag, at: Date.now() };
        return { doc: doc2, etag: again.blob.etag };
      }
      throw new Error("AintFlix blob DB could not be created or read");
    }
  }
  const doc = parseDoc(await new Response(result.stream).text());
  gb.__aintflixBlobCache = { doc, etag: result.blob.etag, at: Date.now() };
  return { doc, etag: result.blob.etag };
}

async function blobDoc(): Promise<DbDoc> {
  const c = gb.__aintflixBlobCache;
  if (c && Date.now() - c.at < 2000) return structuredClone(c.doc);
  return structuredClone((await blobReadFresh()).doc);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Serialized read-modify-write. Conditional (ifMatch) writes retry up to 4x
 * with fresh re-read + mutation re-applied; if the precondition still fails
 * (ETag format/race), fall back to an unconditional overwrite of the
 * fresh-read+mutated doc rather than 500-ing the user at this scale.
 */
async function blobMutate(fn: (doc: DbDoc) => void): Promise<void> {
  const run = async () => {
    const { put, BlobPreconditionFailedError } = await import("@vercel/blob");
    const isPrecondition = (err: unknown) =>
      err instanceof BlobPreconditionFailedError ||
      /precondition|etag mismatch/i.test(err instanceof Error ? err.message : String(err));
    for (let attempt = 0; attempt < 4; attempt++) {
      const { doc, etag } = await blobReadFresh();
      const next = structuredClone(doc);
      fn(next);
      const bare = normalizeEtag(etag);
      try {
        const written = await put(BLOB_PATH, serializeDoc(next), {
          access: "private", contentType: "application/json", addRandomSuffix: false,
          allowOverwrite: true, ...(bare ? { ifMatch: bare } : {}),
        });
        gb.__aintflixBlobCache = { doc: next, etag: written.etag ?? null, at: Date.now() };
        return;
      } catch (err) {
        if (!isPrecondition(err)) {
          console.error("[AintFlix] Blob DB write failed:", err instanceof Error ? err.message : err);
          throw err;
        }
        if (attempt < 3) { await sleep(120 * (attempt + 1) + Math.random() * 120); continue; }
        console.warn("[AintFlix] Blob DB ETag precondition kept failing; unconditional overwrite fallback.");
        const fresh = structuredClone((await blobReadFresh()).doc);
        fn(fresh);
        const written = await put(BLOB_PATH, serializeDoc(fresh), {
          access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true,
        });
        gb.__aintflixBlobCache = { doc: fresh, etag: written.etag ?? null, at: Date.now() };
        return;
      }
    }
  };
  const prev = gb.__aintflixBlobQueue ?? Promise.resolve();
  const next = prev.then(run, run);
  gb.__aintflixBlobQueue = next.catch(() => undefined);
  return next;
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
          password_hash TEXT NOT NULL, dob DATE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), email_verified BOOLEAN NOT NULL DEFAULT true,
          verification_token_hash TEXT, verification_expires_at TIMESTAMPTZ, verification_sent_at TIMESTAMPTZ);
        ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token_hash TEXT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_sent_at TIMESTAMPTZ;
        CREATE TABLE IF NOT EXISTS watch_history (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS watchlist (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS ratings (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS custom_lists (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '[]'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS title_snapshots (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      `);
      // Seed demo account once so a fresh production DB is instantly explorable.
      const demoHash = bcrypt.hashSync("Demo1234!", 10);
      await p.query(
        `INSERT INTO users (id,name,email,password_hash,dob,email_verified) VALUES ('demo-user','Demo Viewer','demo@aintflix.app',$1,'1998-05-14',true)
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
  titleSnapshots: "title_snapshots",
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
    emailVerified: r.email_verified === undefined || r.email_verified === null ? true : Boolean(r.email_verified),
    verificationTokenHash: r.verification_token_hash ? String(r.verification_token_hash) : null,
    verificationExpiresAt: r.verification_expires_at ? new Date(r.verification_expires_at as string).toISOString() : null,
    verificationSentAt: r.verification_sent_at ? new Date(r.verification_sent_at as string).toISOString() : null,
  };
}

// ---------- Public interface ----------
export async function getUserByEmail(email: string): Promise<DbUser | null> {
  const e = email.trim().toLowerCase();
  if (dbMode() === "blob") { const u = (await blobDoc()).users.find((x) => x.email === e); return u ? normalizeUser(u) : null; }
  if (dbMode() === "memory") {
    const id = mem().byEmail.get(e);
    const u = id ? mem().users.get(id) : undefined; return u ? normalizeUser(u) : null;
  }
  const p = await pool();
  const { rows } = await p.query("SELECT * FROM users WHERE email=$1", [e]);
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function getUserById(id: string): Promise<DbUser | null> {
  if (dbMode() === "blob") { const u = (await blobDoc()).users.find((x) => x.id === id); return u ? normalizeUser(u) : null; }
  if (dbMode() === "memory") { const u = mem().users.get(id); return u ? normalizeUser(u) : null; }
  const p = await pool();
  const { rows } = await p.query("SELECT * FROM users WHERE id=$1", [id]);
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function createUser(u: DbUser): Promise<void> {
  if (dbMode() === "blob") {
    await blobMutate((doc) => {
      if (!doc.users.some((x) => x.email === u.email)) doc.users.push(u);
      if (!doc.data[u.id]) doc.data[u.id] = emptyData();
    });
    return;
  }
  if (dbMode() === "memory") {
    mem().users.set(u.id, u);
    mem().byEmail.set(u.email, u.id);
    mem().data.set(u.id, emptyData());
    return;
  }
  const p = await pool();
  await p.query(
    "INSERT INTO users (id,name,email,password_hash,dob,created_at,email_verified,verification_token_hash,verification_expires_at,verification_sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [u.id, u.name, u.email, u.passwordHash, u.dob, u.createdAt, u.emailVerified ?? true,
     u.verificationTokenHash ?? null, u.verificationExpiresAt ?? null, u.verificationSentAt ?? null],
  );
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<DbUser, "name" | "dob" | "passwordHash" | "emailVerified" | "verificationTokenHash" | "verificationExpiresAt" | "verificationSentAt">>,
): Promise<void> {
  if (dbMode() === "blob") {
    await blobMutate((doc) => { const u = doc.users.find((x) => x.id === id); if (u) Object.assign(u, patch); });
    return;
  }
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
  if (patch.emailVerified !== undefined)
    await p.query("UPDATE users SET email_verified=$1 WHERE id=$2", [patch.emailVerified, id]);
  if (patch.verificationTokenHash !== undefined)
    await p.query("UPDATE users SET verification_token_hash=$1 WHERE id=$2", [patch.verificationTokenHash, id]);
  if (patch.verificationExpiresAt !== undefined)
    await p.query("UPDATE users SET verification_expires_at=$1 WHERE id=$2", [patch.verificationExpiresAt, id]);
  if (patch.verificationSentAt !== undefined)
    await p.query("UPDATE users SET verification_sent_at=$1 WHERE id=$2", [patch.verificationSentAt, id]);
}

export async function deleteUser(id: string): Promise<void> {
  if (dbMode() === "blob") {
    await blobMutate((doc) => { doc.users = doc.users.filter((u) => u.id !== id); delete doc.data[id]; });
    return;
  }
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
  if (dbMode() === "blob") {
    const doc = await blobDoc();
    const d = doc.data[id];
    if (!d) return id === "demo-user" ? demoData() : emptyData();
    return {
      ...emptyData(), ...d,
      preferences: { ...DEFAULT_PREFS, ...(d.preferences ?? {}) },
      titleSnapshots:
        d.titleSnapshots && typeof d.titleSnapshots === "object" ? d.titleSnapshots : {},
    };
  }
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
  if (dbMode() === "blob") {
    await blobMutate((doc) => {
      const cur = doc.data[id] ?? emptyData();
      doc.data[id] = { ...cur, ...structuredClone(patch) };
    });
    return;
  }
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

export async function getUserByVerificationTokenHash(hash: string): Promise<DbUser | null> {
  if (!hash) return null;
  if (dbMode() === "blob") {
    const u = (await blobDoc()).users.find((x) => x.verificationTokenHash === hash);
    return u ? normalizeUser(u) : null;
  }
  if (dbMode() === "memory") {
    const u = [...mem().users.values()].find((x) => x.verificationTokenHash === hash);
    return u ? normalizeUser(u) : null;
  }
  const p = await pool();
  const { rows } = await p.query("SELECT * FROM users WHERE verification_token_hash=$1", [hash]);
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function getAttempts(key: string): Promise<AttemptState> {
  if (dbMode() === "blob") return (await blobDoc()).attempts[key] ?? { count: 0, lockedUntil: null };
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
  // Best-effort: recording attempts must never fail login/signup.
  try { await setAttemptsInner(key, state); }
  catch (err) { console.warn("[AintFlix] Could not record login attempts:", err instanceof Error ? err.message : err); }
}
async function setAttemptsInner(key: string, state: AttemptState): Promise<void> {
  if (dbMode() === "blob") { await blobMutate((doc) => { doc.attempts[key] = state; }); return; }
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
