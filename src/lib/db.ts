/**
 * Hybrid Database Module
 * - If TURSO_DATABASE_URL is set -> uses Turso (cloud LibSQL/SQLite)
 * - Otherwise -> uses local JSON database (atomic file writes + memory fallback on serverless EROFS)
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import type { Client, InValue } from '@libsql/client';
import {
  Candidate,
  CandidateCreateInput,
  CandidateStats,
  CandidateStatus,
  CandidateUpdateInput,
  FilterParams,
  Language,
  Note,
  SystemInfo,
} from '@/types';
import { includesNormalized, sortCandidates } from '@/lib/utils';
import { getConfiguredGeminiModel, isGeminiConfigured } from '@/lib/llm';

// ─────────────────────────────────────────────────────────────────────────────
// TURSO MODE (Cloud SQLite)
// ─────────────────────────────────────────────────────────────────────────────

export function isTursoEnabled(): boolean {
  return Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_DATABASE_URL.trim().length > 0);
}

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function getSystemInfo(): SystemInfo {
  const storage = isTursoEnabled()
    ? 'turso'
    : isServerlessRuntime()
      ? 'serverless-ephemeral'
      : 'local-json';
  const ai = isGeminiConfigured() ? 'gemini' : 'regex';
  const blob = process.env.BLOB_READ_WRITE_TOKEN ? 'vercel-blob' : 'local-disk';

  return {
    storage,
    ai,
    blob,
    geminiModel: ai === 'gemini' ? getConfiguredGeminiModel() : null,
  };
}

let tursoClientInstance: Client | null = null;
let tursoSchemaInitialized = false;

async function getTursoClient(): Promise<Client> {
  if (!tursoClientInstance) {
    const { createClient } = await import('@libsql/client');
    tursoClientInstance = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });
  }
  return tursoClientInstance;
}

async function ensureTursoSchema(): Promise<void> {
  if (tursoSchemaInitialized) return;
  const db = await getTursoClient();
  await db.executeMultiple(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS candidates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      location TEXT,
      university TEXT,
      department TEXT,
      graduation_year TEXT,
      skills TEXT DEFAULT '[]',
      experience_years REAL DEFAULT 0,
      last_position TEXT,
      last_company TEXT,
      languages TEXT DEFAULT '[]',
      summary TEXT,
      status TEXT DEFAULT 'Yeni',
      rating INTEGER,
      linkedin_url TEXT,
      portfolio_url TEXT,
      raw_text TEXT,
      file_path TEXT,
      file_name TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      candidate_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE
    );
  `);

  // Backward-compatible schema migrations for pre-existing Turso tables
  const migrations = [
    'ALTER TABLE candidates ADD COLUMN rating INTEGER',
    'ALTER TABLE candidates ADD COLUMN linkedin_url TEXT',
    'ALTER TABLE candidates ADD COLUMN portfolio_url TEXT',
    'ALTER TABLE candidates ADD COLUMN raw_text TEXT',
  ];
  for (const sql of migrations) {
    try {
      await db.execute(sql);
    } catch {
      // Column already exists
    }
  }

  tursoSchemaInitialized = true;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (Array.isArray(raw)) return raw as unknown as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeCandidateRecord(raw: Partial<Candidate> & { id: number; name: string }): Candidate {
  return {
    id: Number(raw.id),
    name: String(raw.name),
    email: raw.email ?? null,
    phone: raw.phone ?? null,
    location: raw.location ?? null,
    university: raw.university ?? null,
    department: raw.department ?? null,
    graduation_year: raw.graduation_year ?? null,
    skills: safeJsonParse<string[]>(raw.skills, []),
    experience_years:
      raw.experience_years !== null && raw.experience_years !== undefined
        ? Number(raw.experience_years) || 0
        : 0,
    last_position: raw.last_position ?? null,
    last_company: raw.last_company ?? null,
    languages: safeJsonParse<Language[]>(raw.languages, []),
    summary: raw.summary ?? null,
    status: (raw.status as CandidateStatus) || 'Yeni',
    rating:
      raw.rating !== null && raw.rating !== undefined && Number.isFinite(Number(raw.rating))
        ? Number(raw.rating)
        : null,
    linkedin_url: raw.linkedin_url ?? null,
    portfolio_url: raw.portfolio_url ?? null,
    raw_text: raw.raw_text ?? null,
    file_path: raw.file_path ?? null,
    file_name: raw.file_name ?? null,
    created_at: String(raw.created_at || now()),
    updated_at: String(raw.updated_at || now()),
    note_count: raw.note_count !== undefined ? Number(raw.note_count) : undefined,
  };
}

function rowToCandidate(row: Record<string, unknown>): Candidate {
  return normalizeCandidateRecord({
    id: Number(row.id),
    name: String(row.name ?? ''),
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    location: (row.location as string | null) ?? null,
    university: (row.university as string | null) ?? null,
    department: (row.department as string | null) ?? null,
    graduation_year: (row.graduation_year as string | null) ?? null,
    skills: safeJsonParse<string[]>(row.skills, []),
    experience_years: row.experience_years !== null && row.experience_years !== undefined ? Number(row.experience_years) : 0,
    last_position: (row.last_position as string | null) ?? null,
    last_company: (row.last_company as string | null) ?? null,
    languages: safeJsonParse<Language[]>(row.languages, []),
    summary: (row.summary as string | null) ?? null,
    status: (row.status as CandidateStatus) || 'Yeni',
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    linkedin_url: (row.linkedin_url as string | null) ?? null,
    portfolio_url: (row.portfolio_url as string | null) ?? null,
    raw_text: (row.raw_text as string | null) ?? null,
    file_path: (row.file_path as string | null) ?? null,
    file_name: (row.file_name as string | null) ?? null,
    created_at: String(row.created_at ?? now()),
    updated_at: String(row.updated_at ?? now()),
    note_count: row.note_count !== undefined ? Number(row.note_count) : undefined,
  });
}

function rowToNote(row: Record<string, unknown>): Note {
  return {
    id: Number(row.id),
    candidate_id: Number(row.candidate_id),
    content: String(row.content ?? ''),
    created_at: String(row.created_at ?? now()),
    updated_at: String(row.updated_at ?? now()),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// SAFE LOCAL / SERVERLESS JSON STORE
// ─────────────────────────────────────────────────────────────────────────────

declare global {
  // eslint-disable-next-line no-var
  var __memoryCandidates: Candidate[] | undefined;
  // eslint-disable-next-line no-var
  var __memoryNotes: Note[] | undefined;
}

if (!global.__memoryCandidates) {
  global.__memoryCandidates = [];
}
if (!global.__memoryNotes) {
  global.__memoryNotes = [];
}

export function getStorageBaseDir(): string {
  if (process.env.ATS_STORAGE_DIR && process.env.ATS_STORAGE_DIR.trim()) {
    return process.env.ATS_STORAGE_DIR.trim();
  }
  if (isServerlessRuntime()) {
    return os.tmpdir();
  }
  return process.cwd();
}

function getDataDir(): string {
  return path.join(getStorageBaseDir(), 'data');
}

function ensureLocalFiles(): void {
  try {
    const dataDir = getDataDir();
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const candFile = path.join(dataDir, 'candidates.json');
    if (!fs.existsSync(candFile)) {
      fs.writeFileSync(candFile, '[]', 'utf-8');
    }
    const notesFile = path.join(dataDir, 'notes.json');
    if (!fs.existsSync(notesFile)) {
      fs.writeFileSync(notesFile, '[]', 'utf-8');
    }

    const uploadsDir = path.join(getStorageBaseDir(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
  } catch (err) {
    console.warn('Disk storage warning, falling back to memory:', err);
  }
}

function readJSON<T>(filename: 'candidates.json' | 'notes.json'): T[] {
  ensureLocalFiles();
  const filePath = path.join(getDataDir(), filename);
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as T[];
      if (Array.isArray(parsed)) {
        if (filename === 'candidates.json') {
          const normalized = (parsed as unknown as Array<Partial<Candidate> & { id: number; name: string }>).map(
            normalizeCandidateRecord
          );
          global.__memoryCandidates = normalized;
          return normalized as unknown as T[];
        }
        global.__memoryNotes = parsed as unknown as Note[];
        return parsed;
      }
    }
  } catch (err) {
    console.warn(`readJSON ${filename} failed, using memory:`, err);
  }

  return (filename === 'candidates.json'
    ? global.__memoryCandidates
    : global.__memoryNotes) as unknown as T[];
}

function writeJSON<T>(filename: 'candidates.json' | 'notes.json', data: T[]): void {
  ensureLocalFiles();
  if (filename === 'candidates.json') {
    global.__memoryCandidates = data as unknown as Candidate[];
  } else {
    global.__memoryNotes = data as unknown as Note[];
  }

  const filePath = path.join(getDataDir(), filename);
  const serialized = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;

  try {
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      fs.writeFileSync(filePath, serialized, 'utf-8');
    } catch (err) {
      console.warn(`writeJSON ${filename} disk write failed, preserved in memory:`, err);
    }
  }
}

function nextId(items: Array<{ id: number }>): number {
  return items.length === 0 ? 1 : Math.max(...items.map((i) => i.id)) + 1;
}

function now(): string {
  return new Date().toISOString();
}

function computeStats(list: Candidate[]): CandidateStats {
  return {
    total: list.length,
    new: list.filter((c) => c.status === 'Yeni').length,
    reviewed: list.filter((c) => c.status === 'İncelendi').length,
    interview: list.filter((c) => c.status === 'Görüşme Planlandı').length,
    offer: list.filter((c) => c.status === 'Teklif Yapıldı').length,
    rejected: list.filter((c) => c.status === 'Reddedildi').length,
  };
}

function applyCandidateFilters(list: Candidate[], params: FilterParams): Candidate[] {
  let filtered = list;

  if (params.search?.trim()) {
    const tokens = params.search.trim().split(/\s+/).filter(Boolean);
    filtered = filtered.filter((c) => {
      const searchableFields = [
        c.name,
        c.email,
        c.phone,
        c.location,
        c.university,
        c.department,
        c.last_position,
        c.last_company,
        c.summary,
        c.raw_text,
        ...c.skills,
      ];
      return tokens.every((token) =>
        searchableFields.some((field) => includesNormalized(field, token))
      );
    });
  }

  if (params.university?.trim()) {
    filtered = filtered.filter((c) => includesNormalized(c.university, params.university!));
  }

  if (params.department?.trim()) {
    filtered = filtered.filter((c) => includesNormalized(c.department, params.department!));
  }

  if (params.location?.trim()) {
    filtered = filtered.filter((c) => includesNormalized(c.location, params.location!));
  }

  if (params.status) {
    filtered = filtered.filter((c) => c.status === params.status);
  }

  if (params.min_experience !== undefined && Number.isFinite(params.min_experience)) {
    filtered = filtered.filter((c) => (c.experience_years ?? 0) >= params.min_experience!);
  }

  if (params.max_experience !== undefined && Number.isFinite(params.max_experience)) {
    filtered = filtered.filter((c) => (c.experience_years ?? 0) <= params.max_experience!);
  }

  if (params.min_rating !== undefined && Number.isFinite(params.min_rating)) {
    filtered = filtered.filter((c) => (c.rating ?? 0) >= params.min_rating!);
  }

  if (params.skills && params.skills.length > 0) {
    filtered = filtered.filter((c) =>
      params.skills!.every((skill) =>
        c.skills.some((s) => includesNormalized(s, skill))
      )
    );
  }

  return sortCandidates(filtered, params.sort || 'newest');
}

// ─────────────────────────────────────────────────────────────────────────────
// CANDIDATE REPOSITORY METHODS
// ─────────────────────────────────────────────────────────────────────────────

export async function getAllCandidates(): Promise<Candidate[]> {
  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute(`
      SELECT c.*, (SELECT COUNT(*) FROM notes n WHERE n.candidate_id = c.id) AS note_count
      FROM candidates c
      ORDER BY c.created_at DESC
    `);
    return result.rows.map((r) => rowToCandidate(r as unknown as Record<string, unknown>));
  }

  const candidates = readJSON<Candidate>('candidates.json');
  const notes = readJSON<Note>('notes.json');
  const noteCountMap = new Map<number, number>();
  for (const n of notes) {
    noteCountMap.set(n.candidate_id, (noteCountMap.get(n.candidate_id) || 0) + 1);
  }

  return sortCandidates(
    candidates.map((c) => ({ ...c, note_count: noteCountMap.get(c.id) || 0 })),
    'newest'
  );
}

export async function getCandidateById(id: number): Promise<Candidate | null> {
  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({
      sql: `
        SELECT c.*, (SELECT COUNT(*) FROM notes n WHERE n.candidate_id = c.id) AS note_count
        FROM candidates c
        WHERE c.id = ?
      `,
      args: [id],
    });
    if (result.rows.length === 0) return null;
    return rowToCandidate(result.rows[0] as unknown as Record<string, unknown>);
  }

  const list = readJSON<Candidate>('candidates.json');
  const found = list.find((c) => c.id === id);
  if (!found) return null;
  const noteCount = readJSON<Note>('notes.json').filter((n) => n.candidate_id === id).length;
  return { ...found, note_count: noteCount };
}

export async function findCandidateByEmail(email: string): Promise<Candidate | null> {
  const cleaned = email.trim().toLowerCase();
  if (!cleaned) return null;

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({
      sql: 'SELECT * FROM candidates WHERE LOWER(TRIM(email)) = ? LIMIT 1',
      args: [cleaned],
    });
    if (result.rows.length === 0) return null;
    return rowToCandidate(result.rows[0] as unknown as Record<string, unknown>);
  }

  const list = readJSON<Candidate>('candidates.json');
  return list.find((c) => (c.email || '').trim().toLowerCase() === cleaned) || null;
}

export async function createCandidate(data: CandidateCreateInput): Promise<Candidate> {
  const timestamp = now();

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({
      sql: `INSERT INTO candidates (
              name, email, phone, location, university, department,
              graduation_year, skills, experience_years, last_position, last_company,
              languages, summary, status, rating, linkedin_url, portfolio_url, raw_text,
              file_path, file_name, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        data.name,
        data.email ?? null,
        data.phone ?? null,
        data.location ?? null,
        data.university ?? null,
        data.department ?? null,
        data.graduation_year ?? null,
        JSON.stringify(data.skills ?? []),
        data.experience_years ?? 0,
        data.last_position ?? null,
        data.last_company ?? null,
        JSON.stringify(data.languages ?? []),
        data.summary ?? null,
        data.status || 'Yeni',
        data.rating ?? null,
        data.linkedin_url ?? null,
        data.portfolio_url ?? null,
        data.raw_text ?? null,
        data.file_path ?? null,
        data.file_name ?? null,
        timestamp,
        timestamp,
      ],
    });
    const candidate = await getCandidateById(Number(result.lastInsertRowid));
    return candidate!;
  }

  const candidates = readJSON<Candidate>('candidates.json');
  const candidate: Candidate = normalizeCandidateRecord({
    ...data,
    id: nextId(candidates),
    created_at: timestamp,
    updated_at: timestamp,
    note_count: 0,
  });
  writeJSON('candidates.json', [...candidates, candidate]);
  return candidate;
}

export async function updateCandidate(
  id: number,
  updates: CandidateUpdateInput
): Promise<Candidate | null> {
  const timestamp = now();

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const existing = await getCandidateById(id);
    if (!existing) return null;

    const db = await getTursoClient();
    const setClauses: string[] = [];
    const args: InValue[] = [];

    const assign = (col: string, val: InValue) => {
      setClauses.push(`${col} = ?`);
      args.push(val);
    };

    if (updates.name !== undefined) assign('name', updates.name);
    if (updates.email !== undefined) assign('email', updates.email);
    if (updates.phone !== undefined) assign('phone', updates.phone);
    if (updates.location !== undefined) assign('location', updates.location);
    if (updates.university !== undefined) assign('university', updates.university);
    if (updates.department !== undefined) assign('department', updates.department);
    if (updates.graduation_year !== undefined) assign('graduation_year', updates.graduation_year);
    if (updates.skills !== undefined) assign('skills', JSON.stringify(updates.skills));
    if (updates.experience_years !== undefined) assign('experience_years', updates.experience_years ?? 0);
    if (updates.last_position !== undefined) assign('last_position', updates.last_position);
    if (updates.last_company !== undefined) assign('last_company', updates.last_company);
    if (updates.languages !== undefined) assign('languages', JSON.stringify(updates.languages));
    if (updates.summary !== undefined) assign('summary', updates.summary);
    if (updates.status !== undefined) assign('status', updates.status);
    if (updates.rating !== undefined) assign('rating', updates.rating);
    if (updates.linkedin_url !== undefined) assign('linkedin_url', updates.linkedin_url);
    if (updates.portfolio_url !== undefined) assign('portfolio_url', updates.portfolio_url);
    if (updates.raw_text !== undefined) assign('raw_text', updates.raw_text);

    if (setClauses.length === 0) return existing;

    assign('updated_at', timestamp);
    args.push(id);

    await db.execute({
      sql: `UPDATE candidates SET ${setClauses.join(', ')} WHERE id = ?`,
      args,
    });

    return getCandidateById(id);
  }

  const candidates = readJSON<Candidate>('candidates.json');
  const idx = candidates.findIndex((c) => c.id === id);
  if (idx === -1) return null;

  candidates[idx] = normalizeCandidateRecord({
    ...candidates[idx],
    ...updates,
    id: candidates[idx].id,
    created_at: candidates[idx].created_at,
    updated_at: timestamp,
  });

  writeJSON('candidates.json', candidates);
  const noteCount = readJSON<Note>('notes.json').filter((n) => n.candidate_id === id).length;
  return { ...candidates[idx], note_count: noteCount };
}

export async function updateCandidateStatus(
  id: number,
  status: CandidateStatus
): Promise<Candidate | null> {
  return updateCandidate(id, { status });
}

export async function bulkUpdateCandidateStatus(
  ids: number[],
  status: CandidateStatus
): Promise<number> {
  if (ids.length === 0) return 0;
  const uniqueIds = Array.from(new Set(ids));
  const timestamp = now();

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const placeholders = uniqueIds.map(() => '?').join(', ');
    const result = await db.execute({
      sql: `UPDATE candidates SET status = ?, updated_at = ? WHERE id IN (${placeholders})`,
      args: [status, timestamp, ...uniqueIds],
    });
    return result.rowsAffected ?? 0;
  }

  const idSet = new Set(uniqueIds);
  const candidates = readJSON<Candidate>('candidates.json');
  let count = 0;
  const next = candidates.map((c) => {
    if (idSet.has(c.id)) {
      count++;
      return { ...c, status, updated_at: timestamp };
    }
    return c;
  });

  if (count > 0) writeJSON('candidates.json', next);
  return count;
}

export async function deleteCandidate(id: number): Promise<boolean> {
  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    await db.execute({ sql: 'DELETE FROM notes WHERE candidate_id = ?', args: [id] });
    const result = await db.execute({ sql: 'DELETE FROM candidates WHERE id = ?', args: [id] });
    return (result.rowsAffected ?? 0) > 0;
  }

  const candidates = readJSON<Candidate>('candidates.json');
  const filtered = candidates.filter((c) => c.id !== id);
  if (filtered.length === candidates.length) return false;
  writeJSON('candidates.json', filtered);

  const notes = readJSON<Note>('notes.json').filter((n) => n.candidate_id !== id);
  writeJSON('notes.json', notes);
  return true;
}

export async function bulkDeleteCandidates(ids: number[]): Promise<Candidate[]> {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  const all = await getAllCandidates();
  const targets = all.filter((c) => idSet.has(c.id));
  if (targets.length === 0) return [];

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const targetIds = targets.map((c) => c.id);
    const placeholders = targetIds.map(() => '?').join(', ');
    await db.execute({ sql: `DELETE FROM notes WHERE candidate_id IN (${placeholders})`, args: targetIds });
    await db.execute({ sql: `DELETE FROM candidates WHERE id IN (${placeholders})`, args: targetIds });
    return targets;
  }

  const candidates = readJSON<Candidate>('candidates.json');
  writeJSON('candidates.json', candidates.filter((c) => !idSet.has(c.id)));
  const notes = readJSON<Note>('notes.json');
  writeJSON('notes.json', notes.filter((n) => !idSet.has(n.candidate_id)));
  return targets;
}

export async function queryCandidates(params: FilterParams = {}): Promise<Candidate[]> {
  const all = await getAllCandidates();
  return applyCandidateFilters(all, params);
}

export async function queryCandidatesWithStats(
  params: FilterParams = {}
): Promise<{ candidates: Candidate[]; stats: CandidateStats; totalCount: number }> {
  const all = await getAllCandidates();
  return {
    candidates: applyCandidateFilters(all, params),
    stats: computeStats(all),
    totalCount: all.length,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// NOTE REPOSITORY METHODS
// ─────────────────────────────────────────────────────────────────────────────

export async function getNotesByCandidate(candidateId: number): Promise<Note[]> {
  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({
      sql: 'SELECT * FROM notes WHERE candidate_id = ? ORDER BY created_at DESC',
      args: [candidateId],
    });
    return result.rows.map((r) => rowToNote(r as unknown as Record<string, unknown>));
  }

  return readJSON<Note>('notes.json')
    .filter((n) => n.candidate_id === candidateId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function createNote(candidateId: number, content: string): Promise<Note> {
  const timestamp = now();

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({
      sql: 'INSERT INTO notes (candidate_id, content, created_at, updated_at) VALUES (?, ?, ?, ?)',
      args: [candidateId, content, timestamp, timestamp],
    });
    const res2 = await db.execute({
      sql: 'SELECT * FROM notes WHERE id = ?',
      args: [Number(result.lastInsertRowid)],
    });
    return rowToNote(res2.rows[0] as unknown as Record<string, unknown>);
  }

  const notes = readJSON<Note>('notes.json');
  const note: Note = {
    id: nextId(notes),
    candidate_id: candidateId,
    content,
    created_at: timestamp,
    updated_at: timestamp,
  };
  writeJSON('notes.json', [...notes, note]);
  return note;
}

export async function updateNote(id: number, content: string): Promise<Note | null> {
  const timestamp = now();

  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    await db.execute({
      sql: 'UPDATE notes SET content = ?, updated_at = ? WHERE id = ?',
      args: [content, timestamp, id],
    });
    const result = await db.execute({ sql: 'SELECT * FROM notes WHERE id = ?', args: [id] });
    if (result.rows.length === 0) return null;
    return rowToNote(result.rows[0] as unknown as Record<string, unknown>);
  }

  const notes = readJSON<Note>('notes.json');
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  notes[idx] = { ...notes[idx], content, updated_at: timestamp };
  writeJSON('notes.json', notes);
  return notes[idx];
}

export async function deleteNote(id: number): Promise<boolean> {
  if (isTursoEnabled()) {
    await ensureTursoSchema();
    const db = await getTursoClient();
    const result = await db.execute({ sql: 'DELETE FROM notes WHERE id = ?', args: [id] });
    return (result.rowsAffected ?? 0) > 0;
  }

  const notes = readJSON<Note>('notes.json');
  const filtered = notes.filter((n) => n.id !== id);
  if (filtered.length === notes.length) return false;
  writeJSON('notes.json', filtered);
  return true;
}
