import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  bulkDeleteCandidates,
  bulkUpdateCandidateStatus,
  createCandidate,
  createNote,
  deleteCandidate,
  deleteNote,
  findCandidateByEmail,
  getCandidateById,
  getNotesByCandidate,
  queryCandidatesWithStats,
  updateCandidate,
  updateNote,
} from '@/lib/db';
import { validateCandidateCreate, validateCandidateUpdate } from '@/lib/validation';

describe('database repository & validation (isolated local JSON)', () => {
  let tmpDir: string;
  const origStorageDir = process.env.ATS_STORAGE_DIR;
  const origTurso = process.env.TURSO_DATABASE_URL;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-ats-test-'));
    process.env.ATS_STORAGE_DIR = tmpDir;
    delete process.env.TURSO_DATABASE_URL;
  });

  afterEach(() => {
    if (origStorageDir !== undefined) process.env.ATS_STORAGE_DIR = origStorageDir;
    else delete process.env.ATS_STORAGE_DIR;
    if (origTurso !== undefined) process.env.TURSO_DATABASE_URL = origTurso;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports full candidate & note CRUD, cascading delete, stats, and Turkish search', async () => {
    const c1 = await createCandidate({
      name: 'İrem Özdemir',
      email: 'irem@example.com',
      phone: '+90 555 111 22 33',
      location: 'İstanbul',
      university: 'Boğaziçi Üniversitesi',
      department: 'Bilgisayar Mühendisliği',
      graduation_year: '2021',
      skills: ['React', 'TypeScript', 'Node.js'],
      experience_years: 4,
      last_position: 'Frontend Developer',
      last_company: 'Fintech A.Ş.',
      languages: [{ language: 'İngilizce', level: 'C1' }],
      summary: 'Modern web uygulamaları geliştiriyor.',
      status: 'Yeni',
      rating: 4,
      linkedin_url: 'https://linkedin.com/in/irem',
      portfolio_url: null,
      raw_text: 'İrem Özdemir React GraphQL deneyimi',
      file_path: null,
      file_name: null,
    });

    const c2 = await createCandidate({
      name: 'Burak Şahin',
      email: 'burak@example.com',
      phone: null,
      location: 'Ankara',
      university: 'ODTÜ',
      department: 'Endüstri Mühendisliği',
      graduation_year: '2019',
      skills: ['Python', 'SQL'],
      experience_years: 6,
      last_position: 'Data Analyst',
      last_company: 'Veri Ltd.',
      languages: [],
      summary: 'Veri analitiği uzmanı.',
      status: 'Görüşme Planlandı',
      rating: 5,
      linkedin_url: null,
      portfolio_url: null,
      raw_text: null,
      file_path: null,
      file_name: null,
    });

    // Duplicate email lookup
    const dup = await findCandidateByEmail('IREM@EXAMPLE.COM');
    expect(dup?.id).toBe(c1.id);

    // Notes CRUD + note_count reflection
    const n1 = await createNote(c1.id, 'Teknik mülakat olumlu geçti.');
    const updatedNote = await updateNote(n1.id, 'Teknik mülakat çok olumlu geçti.');
    expect(updatedNote?.content).toBe('Teknik mülakat çok olumlu geçti.');

    const loadedC1 = await getCandidateById(c1.id);
    expect(loadedC1?.note_count).toBe(1);

    // Full profile edit
    const editedC1 = await updateCandidate(c1.id, {
      location: 'İzmir',
      rating: 5,
      skills: ['React', 'TypeScript', 'Next.js'],
    });
    expect(editedC1?.location).toBe('İzmir');
    expect(editedC1?.rating).toBe(5);
    expect(editedC1?.skills).toContain('Next.js');

    // Turkish-normalized multi-token cross-field search & stats
    const searchRes = await queryCandidatesWithStats({ search: 'irem izmir graphql' });
    expect(searchRes.candidates.map((c) => c.id)).toEqual([c1.id]);
    expect(searchRes.stats.total).toBe(2);
    expect(searchRes.stats.interview).toBe(1);

    const locRes = await queryCandidatesWithStats({ location: 'izmir', min_rating: 5 });
    expect(locRes.candidates.map((c) => c.id)).toEqual([c1.id]);

    // Bulk status update
    const bulkCount = await bulkUpdateCandidateStatus([c1.id, c2.id], 'Teklif Yapıldı');
    expect(bulkCount).toBe(2);

    // Deleting candidate cascades notes
    expect(await deleteCandidate(c1.id)).toBe(true);
    expect(await getNotesByCandidate(c1.id)).toEqual([]);

    // Bulk delete remaining candidate
    const deletedList = await bulkDeleteCandidates([c2.id]);
    expect(deletedList.map((c) => c.id)).toEqual([c2.id]);
    expect((await queryCandidatesWithStats()).stats.total).toBe(0);

    // Non-existent note delete returns false
    expect(await deleteNote(9999)).toBe(false);
  });

  it('validates candidate create and update payloads accurately', () => {
    expect(validateCandidateCreate({ name: 'A' }).ok).toBe(false);
    expect(validateCandidateCreate({ name: 'Ali Veli', email: 'not-an-email' }).ok).toBe(false);
    expect(validateCandidateCreate({ name: 'Ali Veli', rating: 6 }).ok).toBe(false);

    const valid = validateCandidateCreate({
      name: 'Ali Veli',
      email: 'ali@example.com',
      skills: ['React', 'react', 'TypeScript'],
      rating: 4,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.skills).toEqual(['React', 'TypeScript']);
    }

    expect(validateCandidateUpdate({}).ok).toBe(false);
    expect(validateCandidateUpdate({ status: 'Geçersiz' }).ok).toBe(false);
    expect(validateCandidateUpdate({ status: 'İncelendi', rating: 5 }).ok).toBe(true);
  });
});
