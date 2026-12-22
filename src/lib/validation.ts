import { CandidateCreateInput, CandidateUpdateInput, FilterParams, Language } from '@/types';
import {
  isValidEmail,
  isValidSort,
  isValidStatus,
  normalizeUrl,
  parseOptionalNumber,
} from '@/lib/utils';

type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };

function cleanNullableString(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function cleanSkills(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const s = String(item ?? '').trim().slice(0, 60);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
    if (out.length >= 50) break;
  }
  return out;
}

function cleanLanguages(val: unknown): Language[] {
  if (!Array.isArray(val)) return [];
  const out: Language[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const language = String(obj.language ?? '').trim().slice(0, 50);
    if (!language) continue;
    const level = String(obj.level ?? 'Belirtilmemiş').trim().slice(0, 50) || 'Belirtilmemiş';
    out.push({ language, level });
    if (out.length >= 20) break;
  }
  return out;
}

function parseRating(val: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (val === null || val === undefined || val === '') return { ok: true, value: null };
  const n = Number(val);
  if (!Number.isInteger(n) || n < 0 || n > 5) {
    return { ok: false, error: 'Puan 0 ile 5 arasında tam sayı olmalıdır.' };
  }
  return { ok: true, value: n === 0 ? null : n };
}

function parseExperience(val: unknown): { ok: true; value: number } | { ok: false; error: string } {
  if (val === null || val === undefined || val === '') return { ok: true, value: 0 };
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 60) {
    return { ok: false, error: 'Deneyim süresi 0 ile 60 yıl arasında olmalıdır.' };
  }
  return { ok: true, value: Math.round(n * 10) / 10 };
}

export function validateCandidateCreate(body: unknown): ValidationResult<CandidateCreateInput> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Geçersiz istek gövdesi.' };
  }
  const raw = body as Record<string, unknown>;
  const name = String(raw.name ?? '').trim();
  if (!name || name.length < 2) {
    return { ok: false, error: 'Aday adı en az 2 karakter olmalıdır.' };
  }

  const email = cleanNullableString(raw.email, 160);
  if (email && !isValidEmail(email)) {
    return { ok: false, error: 'Geçerli bir e-posta adresi girin.' };
  }

  const status = raw.status !== undefined ? raw.status : 'Yeni';
  if (!isValidStatus(status)) {
    return { ok: false, error: 'Geçersiz aday durumu.' };
  }

  const ratingRes = parseRating(raw.rating);
  if (!ratingRes.ok) return ratingRes;

  const expRes = parseExperience(raw.experience_years);
  if (!expRes.ok) return expRes;

  const rawLinkedin = cleanNullableString(raw.linkedin_url, 300);
  const linkedin_url = rawLinkedin ? normalizeUrl(rawLinkedin) : null;
  if (rawLinkedin && !linkedin_url) {
    return { ok: false, error: 'Geçersiz LinkedIn URL formatı.' };
  }

  const rawPortfolio = cleanNullableString(raw.portfolio_url, 300);
  const portfolio_url = rawPortfolio ? normalizeUrl(rawPortfolio) : null;
  if (rawPortfolio && !portfolio_url) {
    return { ok: false, error: 'Geçersiz portföy/GitHub URL formatı.' };
  }

  return {
    ok: true,
    data: {
      name: name.slice(0, 120),
      email,
      phone: cleanNullableString(raw.phone, 40),
      location: cleanNullableString(raw.location, 100),
      university: cleanNullableString(raw.university, 150),
      department: cleanNullableString(raw.department, 150),
      graduation_year: cleanNullableString(raw.graduation_year, 10),
      skills: cleanSkills(raw.skills),
      experience_years: expRes.value,
      last_position: cleanNullableString(raw.last_position, 120),
      last_company: cleanNullableString(raw.last_company, 120),
      languages: cleanLanguages(raw.languages),
      summary: cleanNullableString(raw.summary, 2000),
      status,
      rating: ratingRes.value,
      linkedin_url,
      portfolio_url,
      raw_text: cleanNullableString(raw.raw_text, 25000),
      file_path: null,
      file_name: null,
    },
  };
}

export function validateCandidateUpdate(body: unknown): ValidationResult<CandidateUpdateInput> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Geçersiz istek gövdesi.' };
  }
  const raw = body as Record<string, unknown>;
  const updates: CandidateUpdateInput = {};

  if ('name' in raw) {
    const name = String(raw.name ?? '').trim();
    if (!name || name.length < 2) {
      return { ok: false, error: 'Aday adı en az 2 karakter olmalıdır.' };
    }
    updates.name = name.slice(0, 120);
  }

  if ('email' in raw) {
    const email = cleanNullableString(raw.email, 160);
    if (email && !isValidEmail(email)) {
      return { ok: false, error: 'Geçerli bir e-posta adresi girin.' };
    }
    updates.email = email;
  }

  if ('phone' in raw) updates.phone = cleanNullableString(raw.phone, 40);
  if ('location' in raw) updates.location = cleanNullableString(raw.location, 100);
  if ('university' in raw) updates.university = cleanNullableString(raw.university, 150);
  if ('department' in raw) updates.department = cleanNullableString(raw.department, 150);
  if ('graduation_year' in raw) updates.graduation_year = cleanNullableString(raw.graduation_year, 10);
  if ('last_position' in raw) updates.last_position = cleanNullableString(raw.last_position, 120);
  if ('last_company' in raw) updates.last_company = cleanNullableString(raw.last_company, 120);
  if ('summary' in raw) updates.summary = cleanNullableString(raw.summary, 2000);

  if ('skills' in raw) {
    if (!Array.isArray(raw.skills)) {
      return { ok: false, error: 'Beceriler dizi formatında olmalıdır.' };
    }
    updates.skills = cleanSkills(raw.skills);
  }

  if ('languages' in raw) {
    if (!Array.isArray(raw.languages)) {
      return { ok: false, error: 'Diller dizi formatında olmalıdır.' };
    }
    updates.languages = cleanLanguages(raw.languages);
  }

  if ('experience_years' in raw) {
    const expRes = parseExperience(raw.experience_years);
    if (!expRes.ok) return expRes;
    updates.experience_years = expRes.value;
  }

  if ('status' in raw) {
    if (!isValidStatus(raw.status)) {
      return { ok: false, error: 'Geçersiz durum.' };
    }
    updates.status = raw.status;
  }

  if ('rating' in raw) {
    const ratingRes = parseRating(raw.rating);
    if (!ratingRes.ok) return ratingRes;
    updates.rating = ratingRes.value;
  }

  if ('linkedin_url' in raw) {
    const rawUrl = cleanNullableString(raw.linkedin_url, 300);
    if (rawUrl) {
      const normalized = normalizeUrl(rawUrl);
      if (!normalized) return { ok: false, error: 'Geçersiz LinkedIn URL formatı.' };
      updates.linkedin_url = normalized;
    } else {
      updates.linkedin_url = null;
    }
  }

  if ('portfolio_url' in raw) {
    const rawUrl = cleanNullableString(raw.portfolio_url, 300);
    if (rawUrl) {
      const normalized = normalizeUrl(rawUrl);
      if (!normalized) return { ok: false, error: 'Geçersiz portföy/GitHub URL formatı.' };
      updates.portfolio_url = normalized;
    } else {
      updates.portfolio_url = null;
    }
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: 'Güncellenecek alan belirtilmedi.' };
  }

  return { ok: true, data: updates };
}

export function parseFilterSearchParams(searchParams: URLSearchParams): FilterParams {
  const rawStatus = searchParams.get('status');
  const rawSort = searchParams.get('sort');

  return {
    search: searchParams.get('search') || undefined,
    university: searchParams.get('university') || undefined,
    department: searchParams.get('department') || undefined,
    location: searchParams.get('location') || undefined,
    skills: searchParams.get('skills')
      ? searchParams
          .get('skills')!
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined,
    min_experience: parseOptionalNumber(searchParams.get('min_experience')),
    max_experience: parseOptionalNumber(searchParams.get('max_experience')),
    min_rating: parseOptionalNumber(searchParams.get('min_rating')),
    status: rawStatus && isValidStatus(rawStatus) ? rawStatus : undefined,
    sort: rawSort && isValidSort(rawSort) ? rawSort : undefined,
  };
}

