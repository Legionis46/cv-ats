import { describe, expect, it } from 'vitest';
import {
  buildContentDisposition,
  candidatesToCSV,
  getAvatarGradient,
  getInitials,
  includesNormalized,
  normalizeTurkish,
  normalizeUrl,
  parsePositiveIntId,
  parseTimestamp,
  sortCandidates,
} from '@/lib/utils';
import { Candidate } from '@/types';

describe('utils', () => {
  it('normalizes Turkish characters consistently', () => {
    expect(normalizeTurkish('İstanbul')).toBe('istanbul');
    expect(normalizeTurkish('YAZILIM MÜHENDİSLİĞİ')).toBe('yazilim muhendisligi');
    expect(normalizeTurkish('OĞUZ ŞAHİN ÇELİK')).toBe('oguz sahin celik');
    expect(includesNormalized('İstanbul Teknik Üniversitesi', 'istanbul teknik')).toBe(true);
    expect(includesNormalized('Ömer Faruk', 'omer')).toBe(true);
  });

  it('validates positive integer IDs strictly', () => {
    expect(parsePositiveIntId('42')).toBe(42);
    expect(parsePositiveIntId(7)).toBe(7);
    expect(parsePositiveIntId('0')).toBeNull();
    expect(parsePositiveIntId('-5')).toBeNull();
    expect(parsePositiveIntId('12abc')).toBeNull();
    expect(parsePositiveIntId('3.14')).toBeNull();
    expect(parsePositiveIntId(undefined)).toBeNull();
  });

  it('normalizes URLs and rejects invalid protocols', () => {
    expect(normalizeUrl('linkedin.com/in/test-user')).toBe('https://linkedin.com/in/test-user');
    expect(normalizeUrl('https://github.com/test')).toBe('https://github.com/test');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });

  it('builds RFC 5987 Content-Disposition for Turkish filenames', () => {
    const header = buildContentDisposition('Ömer Çelik CV.pdf', false);
    expect(header).toContain('attachment;');
    expect(header).toContain('filename="omer_celik_cv.pdf"');
    expect(header).toContain("filename*=UTF-8''");
    expect(buildContentDisposition('ozgecmis.pdf', true)).toMatch(/^inline;/);
  });

  it('handles empty candidate names safely for initials and avatar gradient', () => {
    expect(getInitials('')).toBe('?');
    expect(getInitials('  ')).toBe('?');
    expect(getInitials('iğdir şahin')).toBe('İŞ');
    expect(getAvatarGradient('')).toMatch(/^from-/);
  });

  it('parses both ISO and legacy space-separated timestamps', () => {
    expect(parseTimestamp('2026-09-23 18:20:41').getFullYear()).toBe(2026);
    expect(parseTimestamp('2026-09-23T18:20:41.000Z').getUTCFullYear()).toBe(2026);
    expect(parseTimestamp('invalid').getTime()).toBe(0);
  });

  it('exports UTF-8 BOM CSV and mitigates spreadsheet formula injection', () => {
    const sample: Candidate = {
      id: 1,
      name: '=HYPERLINK("bad")',
      email: 'a@b.com',
      phone: '+905551112233',
      location: 'İstanbul',
      university: 'İTÜ',
      department: 'Bilgisayar Mühendisliği',
      graduation_year: '2022',
      skills: ['React', 'TypeScript'],
      experience_years: 4,
      last_position: 'Senior Developer',
      last_company: 'Acme, Inc.',
      languages: [{ language: 'İngilizce', level: 'C1' }],
      summary: 'Özet',
      status: 'Yeni',
      rating: 5,
      linkedin_url: 'https://linkedin.com/in/test',
      portfolio_url: null,
      raw_text: null,
      file_path: null,
      file_name: null,
      created_at: '2026-09-23T10:00:00.000Z',
      updated_at: '2026-09-23T10:00:00.000Z',
    };

    const csv = candidatesToCSV([sample]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(csv).toContain('"Acme, Inc."');
    expect(csv).toContain('React | TypeScript');
  });

  it('sorts candidates properly across all sort modes', () => {
    const base = {
      email: null,
      phone: null,
      location: null,
      university: null,
      department: null,
      graduation_year: null,
      skills: [],
      last_position: null,
      last_company: null,
      languages: [],
      summary: null,
      status: 'Yeni' as const,
      linkedin_url: null,
      portfolio_url: null,
      raw_text: null,
      file_path: null,
      file_name: null,
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    const list: Candidate[] = [
      { ...base, id: 1, name: 'Zeynep', experience_years: 2, rating: 3, created_at: '2026-01-01T00:00:00.000Z' },
      { ...base, id: 2, name: 'Ahmet', experience_years: 8, rating: 5, created_at: '2026-01-03T00:00:00.000Z' },
      { ...base, id: 3, name: 'Çiğdem', experience_years: 5, rating: 4, created_at: '2026-01-02T00:00:00.000Z' },
    ];

    expect(sortCandidates(list, 'newest').map((c) => c.id)).toEqual([2, 3, 1]);
    expect(sortCandidates(list, 'oldest').map((c) => c.id)).toEqual([1, 3, 2]);
    expect(sortCandidates(list, 'experience_desc').map((c) => c.id)).toEqual([2, 3, 1]);
    expect(sortCandidates(list, 'rating_desc').map((c) => c.id)).toEqual([2, 3, 1]);
    expect(sortCandidates(list, 'name_asc').map((c) => c.name)).toEqual(['Ahmet', 'Çiğdem', 'Zeynep']);
  });

  it('computes accurate pipeline stats and merges ephemeral candidates without zombies', async () => {
    const { computeCandidateStats } = await import('@/lib/utils');
    const { mergeCandidates } = await import('@/lib/client-store');

    const mk = (id: number, status: Candidate['status'], updated: string): Candidate => ({
      id,
      name: `Aday ${id}`,
      email: null,
      phone: null,
      location: null,
      university: null,
      department: null,
      graduation_year: null,
      skills: [],
      experience_years: 1,
      last_position: null,
      last_company: null,
      languages: [],
      summary: null,
      status,
      rating: null,
      linkedin_url: null,
      portfolio_url: null,
      raw_text: null,
      file_path: null,
      file_name: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: updated,
    });

    const local = [
      mk(101, 'Yeni', '2026-01-02T00:00:00.000Z'),
      mk(102, 'Görüşme Planlandı', '2026-01-03T00:00:00.000Z'),
    ];
    const server = [
      mk(102, 'Yeni', '2026-01-01T00:00:00.000Z'), // stale server copy
      mk(103, 'Teklif Yapıldı', '2026-01-04T00:00:00.000Z'),
    ];
    const merged = mergeCandidates(local, server, new Set([101]));
    expect(merged.map((c) => c.id).sort()).toEqual([102, 103]);
    expect(merged.find((c) => c.id === 102)?.status).toBe('Görüşme Planlandı');

    const stats = computeCandidateStats(merged);
    expect(stats).toEqual({
      total: 2,
      new: 0,
      reviewed: 0,
      interview: 1,
      offer: 1,
      rejected: 0,
    });
  });
});
