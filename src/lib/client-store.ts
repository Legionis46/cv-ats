'use client';

/**
 * Browser persistence layer for Vercel ephemeral serverless mode (when Turso/Blob are not set).
 * - Stores candidates, deleted IDs, and notes in localStorage.
 * - Stores original uploaded CV files (PDF/DOCX/DOC/TXT) in IndexedDB so downloads
 *   and inline PDF previews work 100% reliably across stateless serverless invocations.
 */
import { Candidate, Note } from '@/types';

const CANDIDATES_KEY = 'talentpool_candidates_v2';
const LEGACY_KEYS = ['talentpool_candidates_cache', 'talentpool_ephemeral_cache'];
const DELETED_IDS_KEY = 'talentpool_deleted_ids_v2';
const NOTES_KEY = 'talentpool_notes_v2';

const IDB_NAME = 'talentpool_cv_files';
const IDB_STORE = 'files';
const IDB_VERSION = 1;

export interface StoredCVFile {
  candidateId: number;
  fileName: string;
  mimeType: string;
  blob: Blob;
  savedAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// localStorage: Candidates, Deleted IDs, Notes
// ─────────────────────────────────────────────────────────────────────────────

export function loadDeletedIds(): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(Number).filter(Number.isFinite) : []);
  } catch {
    return new Set();
  }
}

export function addDeletedIds(ids: number[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const set = loadDeletedIds();
    ids.forEach((id) => set.add(id));
    // Cap size so localStorage never grows unbounded
    const trimmed = Array.from(set).slice(-500);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCachedCandidates(): Candidate[] {
  if (typeof window === 'undefined') return [];
  const deleted = loadDeletedIds();
  try {
    const raw = localStorage.getItem(CANDIDATES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as Candidate[]).filter((c) => c && !deleted.has(c.id));
      }
    }
    // Migrate from legacy cache keys if present
    for (const legacyKey of LEGACY_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = (parsed as Candidate[]).filter((c) => c && !deleted.has(c.id));
          saveCachedCandidates(valid);
          return valid;
        }
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveCachedCandidates(list: Candidate[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CANDIDATES_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export function mergeCandidates(
  localList: Candidate[],
  serverList: Candidate[],
  deletedIds: Set<number>
): Candidate[] {
  const map = new Map<number, Candidate>();
  for (const c of localList) {
    if (!deletedIds.has(c.id)) map.set(c.id, c);
  }
  for (const c of serverList) {
    if (!deletedIds.has(c.id)) {
      const existing = map.get(c.id);
      if (!existing) {
        map.set(c.id, c);
      } else {
        // Keep the most recently updated version
        const existingTime = new Date(existing.updated_at || existing.created_at).getTime() || 0;
        const serverTime = new Date(c.updated_at || c.created_at).getTime() || 0;
        map.set(c.id, serverTime >= existingTime ? c : existing);
      }
    }
  }
  return Array.from(map.values());
}

function loadAllNotesMap(): Record<string, Note[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Note[]>) : {};
  } catch {
    return {};
  }
}

function saveAllNotesMap(map: Record<string, Note[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadCachedNotes(candidateId: number): Note[] {
  const map = loadAllNotesMap();
  return Array.isArray(map[String(candidateId)]) ? map[String(candidateId)] : [];
}

export function saveCachedNotes(candidateId: number, notes: Note[]): void {
  const map = loadAllNotesMap();
  map[String(candidateId)] = notes;
  saveAllNotesMap(map);
}

export function deleteCachedNotes(candidateIds: number[]): void {
  const map = loadAllNotesMap();
  for (const id of candidateIds) {
    delete map[String(id)];
  }
  saveAllNotesMap(map);
}

// ─────────────────────────────────────────────────────────────────────────────
// IndexedDB: Original CV File Storage (PDF / DOCX / DOC / TXT)
// ─────────────────────────────────────────────────────────────────────────────

function openFilesDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'candidateId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLocalCVFile(candidateId: number, file: File): Promise<void> {
  const db = await openFilesDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record: StoredCVFile = {
        candidateId,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        blob: file,
        savedAt: new Date().toISOString(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function getLocalCVFile(candidateId: number): Promise<StoredCVFile | null> {
  const db = await openFilesDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(candidateId);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredCVFile) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteLocalCVFiles(candidateIds: number[]): Promise<void> {
  if (candidateIds.length === 0) return;
  const db = await openFilesDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const id of candidateIds) {
        store.delete(id);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
