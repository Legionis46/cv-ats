import { Candidate, CandidateStatus, SortOption } from '@/types';

export const VALID_STATUSES: CandidateStatus[] = [
  'Yeni',
  'İncelendi',
  'Görüşme Planlandı',
  'Teklif Yapıldı',
  'Reddedildi',
];

export const VALID_SORTS: SortOption[] = [
  'newest',
  'oldest',
  'experience_desc',
  'experience_asc',
  'rating_desc',
  'name_asc',
];

export function isValidStatus(value: unknown): value is CandidateStatus {
  return typeof value === 'string' && VALID_STATUSES.includes(value as CandidateStatus);
}

export function isValidSort(value: unknown): value is SortOption {
  return typeof value === 'string' && VALID_SORTS.includes(value as SortOption);
}

/**
 * Turkish-aware and diacritic-insensitive text normalization for reliable searching.
 * Converts "İstanbul" -> "istanbul", "Yazılım" -> "yazilim", "OĞUZ" -> "oguz".
 */
export function normalizeTurkish(value: string): string {
  return value
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function includesNormalized(haystack: string | null | undefined, needle: string): boolean {
  if (!haystack) return false;
  return normalizeTurkish(haystack).includes(normalizeTurkish(needle));
}

export function parsePositiveIntId(raw: string | number | undefined | null): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  if (!/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function parseOptionalNumber(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function isValidUrl(url: string): boolean {
  try {
    const u = new URL(url.startsWith('http') ? url : `https://${url}`);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isValidUrl(withProtocol) ? withProtocol : null;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Safely parses stored timestamps (both ISO 8601 and legacy "YYYY-MM-DD HH:mm:ss").
 */
export function parseTimestamp(value: string | null | undefined): Date {
  if (!value) return new Date(0);
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date(0) : d;
}

export function formatTurkishDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
): string {
  const date = parseTimestamp(value);
  if (date.getTime() === 0) return value || '-';
  return date.toLocaleDateString('tr-TR', options);
}

export function formatTurkishDateTime(value: string | null | undefined): string {
  const date = parseTimestamp(value);
  if (date.getTime() === 0) return value || '-';
  return date.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getInitials(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toLocaleUpperCase('tr-TR'))
    .join('');
}

const AVATAR_GRADIENTS = [
  'from-blue-500 to-blue-600',
  'from-indigo-500 to-indigo-600',
  'from-emerald-500 to-emerald-600',
  'from-rose-500 to-rose-600',
  'from-amber-500 to-amber-600',
  'from-cyan-500 to-cyan-600',
  'from-teal-500 to-teal-600',
  'from-slate-600 to-slate-700',
];

export function getAvatarGradient(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return AVATAR_GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < cleaned.length; i++) {
    hash = (hash * 31 + cleaned.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

/**
 * Builds an RFC 5987 Content-Disposition header so UTF-8 / Turkish filenames download cleanly.
 */
export function buildContentDisposition(fileName: string, inline = false): string {
  const disposition = inline ? 'inline' : 'attachment';
  const safeBase = fileName.replace(/[\r\n"/\\]/g, '_').trim() || 'cv.pdf';
  const asciiFallback =
    normalizeTurkish(safeBase)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_+/g, '_') || 'cv.pdf';
  const encoded = encodeURIComponent(safeBase);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function escapeCSVField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate CSV formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports candidates to an Excel-compatible UTF-8 CSV string with BOM.
 */
export function candidatesToCSV(candidates: Candidate[]): string {
  const headers = [
    'ID',
    'Ad Soyad',
    'Durum',
    'Puan',
    'E-posta',
    'Telefon',
    'Şehir',
    'Son Pozisyon',
    'Son Şirket',
    'Deneyim (Yıl)',
    'Üniversite',
    'Bölüm',
    'Mezuniyet Yılı',
    'Beceriler',
    'Diller',
    'LinkedIn',
    'Portföy',
    'Kayıt Tarihi',
  ];

  const rows = candidates.map((c) => [
    c.id,
    c.name,
    c.status,
    c.rating ?? '',
    c.email ?? '',
    c.phone ?? '',
    c.location ?? '',
    c.last_position ?? '',
    c.last_company ?? '',
    c.experience_years ?? 0,
    c.university ?? '',
    c.department ?? '',
    c.graduation_year ?? '',
    (c.skills || []).join(' | '),
    (c.languages || []).map((l) => `${l.language} (${l.level})`).join(' | '),
    c.linkedin_url ?? '',
    c.portfolio_url ?? '',
    c.created_at,
  ]);

  const lines = [
    headers.map(escapeCSVField).join(','),
    ...rows.map((r) => r.map(escapeCSVField).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

export function sortCandidates(list: Candidate[], sort: SortOption = 'newest'): Candidate[] {
  const copy = [...list];
  switch (sort) {
    case 'oldest':
      return copy.sort(
        (a, b) => parseTimestamp(a.created_at).getTime() - parseTimestamp(b.created_at).getTime()
      );
    case 'experience_desc':
      return copy.sort((a, b) => (b.experience_years ?? 0) - (a.experience_years ?? 0));
    case 'experience_asc':
      return copy.sort((a, b) => (a.experience_years ?? 0) - (b.experience_years ?? 0));
    case 'rating_desc':
      return copy.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    case 'name_asc':
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    case 'newest':
    default:
      return copy.sort(
        (a, b) => parseTimestamp(b.created_at).getTime() - parseTimestamp(a.created_at).getTime()
      );
  }
}

export async function safeReadJson<T = Record<string, unknown>>(
  res: Response
): Promise<T & { error?: string }> {
  const text = await res.text();
  if (!text) return {} as T & { error?: string };
  try {
    return JSON.parse(text) as T & { error?: string };
  } catch {
    return { error: `Sunucu hatası (HTTP ${res.status})` } as T & { error?: string };
  }
}

export function computeCandidateStats(list: Candidate[]): import('@/types').CandidateStats {
  return {
    total: list.length,
    new: list.filter((c) => c.status === 'Yeni').length,
    reviewed: list.filter((c) => c.status === 'İncelendi').length,
    interview: list.filter((c) => c.status === 'Görüşme Planlandı').length,
    offer: list.filter((c) => c.status === 'Teklif Yapıldı').length,
    rejected: list.filter((c) => c.status === 'Reddedildi').length,
  };
}

export function filterAndSortCandidates(
  list: Candidate[],
  params: import('@/types').FilterParams
): Candidate[] {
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
        ...(c.skills || []),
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
        (c.skills || []).some((s) => includesNormalized(s, skill))
      )
    );
  }

  return sortCandidates(filtered, params.sort || 'newest');
}


