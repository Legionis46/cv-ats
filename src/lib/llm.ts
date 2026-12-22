import { Language, ParsedCV } from '@/types';
import {
  CITIES,
  DEPARTMENTS,
  SKILL_KEYWORDS,
  TURKISH_UNIVERSITIES,
  UNIVERSITY_ABBREVIATIONS,
} from '@/lib/cv-catalog';
import { normalizeTurkish, normalizeUrl } from '@/lib/utils';

const SORTED_UNIVERSITIES = [...TURKISH_UNIVERSITIES].sort((a, b) => b.length - a.length);
const SORTED_DEPARTMENTS = [...DEPARTMENTS].sort((a, b) => b.length - a.length);

const PERSONAL_INFO_NOISE_NORM_RX =
  /(surucu\s*belgesi|ehliyet|driver'?s?\s*licen[cs]e|askerlik|military|medeni\s*(?:hal|durum)|marital|dogum\s*(?:tarihi|yeri)|date\s*of\s*birth|uyruk|nationality|cinsiyet|gender|kan\s*grubu|sigara|seyahat\s*engeli)/;

const SECTION_HEADER_NORM_RX =
  /^(cv|curriculum\s+vitae|ozgecmis|resume|kisisel\s+bilgiler|personal\s+info(?:rmation)?|iletisim|contact|ozet|hakkimda|profil|profile|summary|about\s+me|egitim(?:\s+bilgileri|\s+durumu)?|education|is\s+deneyimi|deneyim(?:ler)?|work\s+experience|professional\s+experience|experience|beceriler|yetenekler|skills|diller|yabanci\s+dil(?:ler)?|languages|sertifikalar|certifications|projeler|projects|referanslar|references|hobiler|hobbies|kariyer\.net|europass)\s*:?$/;

const EDUCATION_NOISE_PREFIX_RX =
  /^.*?(?:(?:s[uü]r[uü]c[uü]|S[UÜ]R[UÜ]C[UÜ])\s*belgesi|ehliyet|askerlik(?:\s*durumu)?|medeni\s*(?:hal|durum)|do[gğ]um\s*(?:tarihi|yeri)|uyruk|cinsiyet|seyahat\s*engeli|(?:e[gğ]itim|E[GĞ][Iİ]T[Iİ]M)(?:\s*(?:bilgileri|durumu))?|education|lisans\s*derecesi|y[uü]ksek\s*lisans|[oö]n\s*lisans|lisans|doktora|bachelor(?:'s)?|master(?:'s)?|[uü]niversite|okul|mezuniyet)\s*[:\-–|•·,]?\s*(?:(?:[ABCE]\d?\s+(?:s[iı]n[iı]f[iı])\b|[ABCE]\d?\b(?=\s*[:\-–|•·,]|\s{2,}))\s*[:\-–|•·,]?\s*)?/i;

const ROLE_KEYWORDS_RX =
  /\b(Senior|Junior|Lead|Principal|Staff|Mid[\s-]?Level|Full[\s-]?Stack|Front[\s-]?End|Back[\s-]?End|Software|Data|DevOps|Cloud|Mobile|QA|Test|Product|Project|UI\/UX|UX|UI|System|Network|Security|AI|ML|HR|İnsan Kaynakları|Yazılım|Veri|Ürün|Proje|Sistem|İş Analisti|Business Analyst|Satış|Pazarlama|Finans|Muhasebe|Operasyon|Üretim|Kalite|Lojistik)?\s*(Engineer|Developer|Architect|Manager|Specialist|Analyst|Designer|Consultant|Lead|Director|Scientist|Intern|Mühendisi|Geliştirici|Geliştirme Uzmanı|Uzmanı|Yöneticisi|Müdürü|Tasarımcısı|Danışmanı|Stajyeri|Koordinatörü|Temsilcisi|Sorumlusu)\b/i;

function isPersonalInfoNoise(line: string): boolean {
  return PERSONAL_INFO_NOISE_NORM_RX.test(normalizeTurkish(line));
}

function isSectionHeader(line: string): boolean {
  return SECTION_HEADER_NORM_RX.test(normalizeTurkish(line));
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasSkillKeyword(text: string, skill: string): boolean {
  const escaped = escapeRegex(skill);
  const pattern = new RegExp(
    `(?<![A-Za-z0-9_ğüşıöçĞÜŞİÖÇ+#.])${escaped}(?![A-Za-z0-9_ğüşıöçĞÜŞİÖÇ+#])`,
    'i'
  );
  return pattern.test(text);
}

function hasNormalizedPhrase(normalizedHaystack: string, normalizedNeedle: string): boolean {
  const rx = new RegExp(`(?<![a-z0-9])${escapeRegex(normalizedNeedle)}(?![a-z0-9])`);
  return rx.test(normalizedHaystack);
}

/**
 * Removes accidentally prepended personal info / CV labels (e.g. "Sürücü Belgesi B", "Eğitim:")
 * from a university string. Used on both regex and AI outputs.
 */
export function sanitizeUniversityName(raw: string | null | undefined): string {
  if (!raw) return '';
  let cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  // If the string already contains a canonical Turkish university name, return that exact canonical name
  const norm = normalizeTurkish(cleaned);
  for (const uni of SORTED_UNIVERSITIES) {
    if (hasNormalizedPhrase(norm, normalizeTurkish(uni))) {
      return uni;
    }
  }

  // Strip known personal-info / section prefixes iteratively
  for (let i = 0; i < 4; i++) {
    const next = cleaned.replace(EDUCATION_NOISE_PREFIX_RX, '').trim();
    if (next === cleaned || next.length < 4) break;
    cleaned = next;
  }

  // Strip trailing personal-info labels if concatenated on the right side
  cleaned = cleaned
    .replace(
      /\s*(?:[|•·,;/-]\s*)?(?:s[uü]r[uü]c[uü]\s*belgesi|ehliyet|askerlik|medeni\s*(?:hal|durum)|do[gğ]um\s*(?:tarihi|yeri)|uyruk|cinsiyet|b\s*s[iı]n[iı]f[iı]).*$/i,
      ''
    )
    .replace(/^[\s\-–•·|,:;()0-9/]+/, '')
    .replace(/[\s\-–•·|,:;()]+$/, '')
    .trim();

  if (isPersonalInfoNoise(cleaned)) {
    return '';
  }

  return cleaned.slice(0, 90);
}

function extractSectionLines(
  lines: string[],
  startNormRx: RegExp,
  stopNormRx: RegExp
): string[] {
  const collected: string[] = [];
  let inSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const norm = normalizeTurkish(trimmed);

    if (!inSection) {
      if (startNormRx.test(norm)) {
        inSection = true;
      }
      continue;
    }

    if (stopNormRx.test(norm)) {
      break;
    }
    collected.push(trimmed);
  }

  return collected;
}

function extractName(lines: string[]): string {
  const citySet = new Set(CITIES.map((c) => normalizeTurkish(c)));

  for (const line of lines.slice(0, 10)) {
    const cleaned = line.replace(/[|•·].*$/, '').trim();
    if (cleaned.length < 3 || cleaned.length > 55) continue;
    if (isSectionHeader(cleaned)) continue;
    if (isPersonalInfoNoise(cleaned)) continue;
    if (/\S+@\S+\.\S+|https?:\/\/|www\.|\d{3,}/i.test(cleaned)) continue;
    if (ROLE_KEYWORDS_RX.test(cleaned)) continue;
    if (/universite|university|fakulte|lise|kolej|enstitu|muhendis/.test(normalizeTurkish(cleaned))) continue;
    if (citySet.has(normalizeTurkish(cleaned.replace(/,.*$/, '')))) continue;

    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-zğüşıöçĞÜŞİÖÇ.'-]+$/.test(w))) {
      return cleaned;
    }
  }

  const fallback = lines.find(
    (l) =>
      l.length >= 3 &&
      l.length <= 55 &&
      !isSectionHeader(l) &&
      !isPersonalInfoNoise(l) &&
      !/\S+@\S+\.\S+|https?:\/\/|\d{4}/i.test(l)
  );
  return fallback ? fallback.slice(0, 60) : 'İsim Bulunamadı';
}

function extractPhone(text: string): string {
  const patterns = [
    /(?:\+90|0090|0)\s*\(?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/,
    /(?:\+90|0090|0)\s*\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/,
    /\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/,
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m) return m[0].trim();
  }
  return '';
}

function extractLanguages(text: string): Language[] {
  const langDefs: Array<{ canonical: string; aliases: string[] }> = [
    { canonical: 'İngilizce', aliases: ['ingilizce', 'english'] },
    { canonical: 'Türkçe', aliases: ['turkce', 'turkish'] },
    { canonical: 'Almanca', aliases: ['almanca', 'german', 'deutsch'] },
    { canonical: 'Fransızca', aliases: ['fransizca', 'french'] },
    { canonical: 'İspanyolca', aliases: ['ispanyolca', 'spanish'] },
    { canonical: 'Rusça', aliases: ['rusca', 'russian'] },
    { canonical: 'Arapça', aliases: ['arapca', 'arabic'] },
    { canonical: 'İtalyanca', aliases: ['italyanca', 'italian'] },
  ];

  const levelPattern =
    /\b(C2|C1|B2|B1|A2|A1|Anadil|Ana\s+dil|Native|Fluent|Akıcı|İleri|Ileri|Advanced|Üst\s+Orta|Upper[\s-]Intermediate|Orta|Intermediate|Başlangıç|Baslangic|Beginner|Temel)\b/i;

  const lines = text.split('\n');
  const results: Language[] = [];

  for (const def of langDefs) {
    const matchedLine = lines.find((line) => {
      const norm = normalizeTurkish(line);
      return def.aliases.some((alias) => hasNormalizedPhrase(norm, alias));
    });
    if (matchedLine) {
      const levelMatch = matchedLine.match(levelPattern);
      results.push({
        language: def.canonical,
        level: levelMatch ? levelMatch[1] : 'Belirtilmemiş',
      });
    }
  }

  return results;
}

function calculateWorkRangeYears(lines: string[]): number {
  const expLines = extractSectionLines(
    lines,
    /^(is\s+deneyimi|deneyim(?:ler)?|work\s+experience|professional\s+experience|experience|kariyer)\s*:?$/,
    /^(egitim(?:\s+bilgileri|\s+durumu)?|education|beceriler|yetenekler|skills|diller|languages|sertifikalar|certifications|projeler|projects|referanslar|references|kisisel\s+bilgiler|hobiler)\s*:?$/
  );
  if (expLines.length === 0) return 0;

  const currentYear = new Date().getFullYear();
  const intervals: Array<[number, number]> = [];
  const rangeRx =
    /\b((?:19[89]\d|20[0-2]\d))\s*[-–/]\s*((?:19[89]\d|20[0-2]\d)|devam(?:\s+ediyor)?|halen|gunumuz|present|current|now)\b/g;

  for (const line of expLines) {
    const norm = normalizeTurkish(line);
    let m: RegExpExecArray | null;
    while ((m = rangeRx.exec(norm)) !== null) {
      const start = parseInt(m[1], 10);
      const endRaw = m[2];
      const end = /^\d{4}$/.test(endRaw) ? parseInt(endRaw, 10) : currentYear;
      if (start >= 1985 && end >= start && end <= currentYear + 1 && end - start <= 40) {
        intervals.push([start, end]);
      }
    }
  }

  if (intervals.length === 0) return 0;

  // Merge overlapping year intervals
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = intervals[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  const total = merged.reduce((sum, [s, e]) => sum + Math.max(0.5, e - s), 0);
  return Math.min(45, Math.round(total * 10) / 10);
}

function extractExperienceYears(text: string, lines: string[]): number {
  const direct = text.match(
    /(\d+(?:[.,]\d+)?)\+?\s*(?:yıl|yil|years?|yrs?)\s*(?:of\s*)?(?:iş\s+|is\s+|profesyonel\s+|sektör\s+|professional\s+)?(?:experience|deneyim|tecrübe|tecrube)/i
  );
  if (direct) {
    const val = parseFloat(direct[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 0 && val <= 50) return Math.round(val * 10) / 10;
  }

  const reverse = text.match(
    /(?:deneyim|tecrübe|experience)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\+?\s*(?:yıl|yil|years?|yrs?)/i
  );
  if (reverse) {
    const val = parseFloat(reverse[1].replace(',', '.'));
    if (Number.isFinite(val) && val >= 0 && val <= 50) return Math.round(val * 10) / 10;
  }

  return calculateWorkRangeYears(lines);
}

function extractGraduationYearFromLines(contextLines: string[]): string {
  for (const line of contextLines) {
    if (/dogum|birth/.test(normalizeTurkish(line))) continue;
    const range = line.match(/\b(?:19[89]\d|20[0-3]\d)\s*[-–/]\s*(19[89]\d|20[0-3]\d)\b/);
    if (range) return range[1];
    const grad = line.match(/(?:mezuniyet|graduation|mezun)\s*[:\-]?\s*(19[89]\d|20[0-3]\d)\b/i);
    if (grad) return grad[1];
  }
  for (const line of contextLines) {
    if (/dogum|birth/.test(normalizeTurkish(line))) continue;
    const single = line.match(/\b(19[89]\d|20[0-3]\d)\b/);
    if (single) return single[1];
  }
  return '';
}

function extractUniversityAndGraduation(text: string, lines: string[]): {
  university: string;
  department: string;
  graduation_year: string;
} {
  let university = '';
  let matchedLineIndex = -1;

  const eduLines = extractSectionLines(
    lines,
    /^(egitim(?:\s+bilgileri|\s+durumu)?|education|akademik\s+gecmis)\s*:?$/,
    /^(is\s+deneyimi|deneyim|experience|beceriler|yetenekler|skills|diller|languages|sertifikalar|certifications|projeler|projects|referanslar|references|kisisel\s+bilgiler|surucu\s+belgesi|ehliyet|hobiler)\s*:?$/
  );

  // Tier 1: Exact canonical match against Turkish/major university catalog (education lines first, then full text)
  const searchOrder = eduLines.length > 0 ? [eduLines, lines] : [lines];
  outer1: for (const candidateLines of searchOrder) {
    for (let i = 0; i < candidateLines.length; i++) {
      const normLine = normalizeTurkish(candidateLines[i]);
      for (const uni of SORTED_UNIVERSITIES) {
        if (hasNormalizedPhrase(normLine, normalizeTurkish(uni))) {
          university = uni;
          matchedLineIndex = lines.indexOf(candidateLines[i]);
          break outer1;
        }
      }
    }
  }

  // Tier 2: Recognized Turkish university abbreviations (case-sensitive word boundary)
  if (!university) {
    outer2: for (const candidateLines of searchOrder) {
      for (let i = 0; i < candidateLines.length; i++) {
        for (const { abbr, canonical } of UNIVERSITY_ABBREVIATIONS) {
          const rx = new RegExp(`(?<![A-Za-zğüşıöçĞÜŞİÖÇ])${escapeRegex(abbr)}(?![A-Za-zğüşıöçĞÜŞİÖÇ])`);
          if (rx.test(candidateLines[i])) {
            university = canonical;
            matchedLineIndex = lines.indexOf(candidateLines[i]);
            break outer2;
          }
        }
      }
    }
  }

  // Tier 3: Unlisted / international university — strictly single-segment, horizontal spaces only, noise-stripped
  if (!university) {
    const genericUniRx =
      /([A-ZĞÜŞİÖÇ][A-Za-zğüşıöçĞÜŞİÖÇ&.'-]*(?:[ ]+(?:of|and|for|ve|de|the|in|at|[A-ZĞÜŞİÖÇ][A-Za-zğüşıöçĞÜŞİÖÇ&.'-]*)){0,5}[ ]+(?:Üniversitesi|Universitesi|University|Enstitüsü|Institute(?:\s+of\s+Technology)?))/;

    outer3: for (const candidateLines of searchOrder) {
      for (let i = 0; i < candidateLines.length; i++) {
        const segments = candidateLines[i].split(/\s{2,}|[|•·;\t]/).map((s) => s.trim()).filter(Boolean);
        for (const seg of segments) {
          const preCleaned = seg.replace(EDUCATION_NOISE_PREFIX_RX, '').trim();
          const m = preCleaned.match(genericUniRx);
          if (m) {
            const sanitized = sanitizeUniversityName(m[1]);
            if (sanitized.length >= 6) {
              university = sanitized;
              matchedLineIndex = lines.indexOf(candidateLines[i]);
              break outer3;
            }
          }
        }
      }
    }
  }

  // Graduation year: search near matched university or inside education section (never birth date!)
  const yearContext: string[] = [];
  if (matchedLineIndex !== -1) {
    yearContext.push(
      lines[matchedLineIndex],
      lines[matchedLineIndex + 1] || '',
      lines[matchedLineIndex - 1] || ''
    );
  }
  yearContext.push(...eduLines);
  let graduation_year = extractGraduationYearFromLines(yearContext);

  if (!graduation_year) {
    const gradMatch = text.match(/(?:mezuniyet|graduation|mezun)\s*[:\-]?\s*(19[89]\d|20[0-3]\d)/i);
    if (gradMatch) graduation_year = gradMatch[1];
  }

  // Department: check education context first, then full text (longest-first with word boundaries)
  let department = '';
  const deptSearchTargets = [
    ...(matchedLineIndex !== -1
      ? [lines.slice(Math.max(0, matchedLineIndex - 1), matchedLineIndex + 4).join('\n')]
      : []),
    ...(eduLines.length > 0 ? [eduLines.join('\n')] : []),
    text,
  ];

  outerDept: for (const target of deptSearchTargets) {
    const normTarget = normalizeTurkish(target);
    for (const dept of SORTED_DEPARTMENTS) {
      if (hasNormalizedPhrase(normTarget, normalizeTurkish(dept))) {
        department = dept;
        break outerDept;
      }
    }
  }

  return { university, department, graduation_year };
}

function extractPositionAndCompany(lines: string[]): {
  last_position: string;
  last_company: string;
} {
  const expLines = extractSectionLines(
    lines,
    /^(is\s+deneyimi|deneyim(?:ler)?|work\s+experience|professional\s+experience|experience)\s*:?$/,
    /^(egitim(?:\s+bilgileri|\s+durumu)?|education|beceriler|yetenekler|skills|diller|languages|sertifikalar|certifications|projeler|projects|referanslar|references)\s*:?$/
  );

  const candidates = [...expLines.slice(0, 12), ...lines.slice(1, 20)];

  for (const line of candidates) {
    if (line.length > 100) continue;
    if (/\S+@\S+\.\S+|https?:\/\//i.test(line)) continue;
    if (isPersonalInfoNoise(line)) continue;
    if (/universite|university|fakulte|lise|mezuniyet/.test(normalizeTurkish(line))) continue;

    const sepMatch = line.match(/^([^@|\-–]{3,55})\s*(?:@|\bat\b|\||[-–])\s*([^@|\-–]{2,55})$/i);
    if (sepMatch) {
      if (ROLE_KEYWORDS_RX.test(sepMatch[1])) {
        const company = sepMatch[2].replace(/\b(19|20)\d{2}.*$/, '').trim();
        return {
          last_position: sepMatch[1].trim(),
          last_company: company.length >= 2 && company.length <= 60 ? company : '',
        };
      }
      if (ROLE_KEYWORDS_RX.test(sepMatch[2])) {
        const company = sepMatch[1].replace(/\b(19|20)\d{2}.*$/, '').trim();
        return {
          last_position: sepMatch[2].replace(/\b(19|20)\d{2}.*$/, '').trim(),
          last_company: company.length >= 2 && company.length <= 60 ? company : '',
        };
      }
    }

    if (ROLE_KEYWORDS_RX.test(line) && line.split(/\s+/).length <= 7) {
      return {
        last_position: line.replace(/\b(19|20)\d{2}.*$/, '').trim(),
        last_company: '',
      };
    }
  }

  return { last_position: '', last_company: '' };
}

function extractSummary(
  lines: string[],
  fallbackParts: {
    last_position: string;
    last_company: string;
    experience_years: number;
    university: string;
    department: string;
    skills: string[];
  }
): string {
  const summaryHeaderNormRx =
    /^(ozet|hakkimda|profil|summary|profile|about\s+me|objective|kariyer\s+hedefi)\s*:?$/;

  for (let i = 0; i < lines.length; i++) {
    if (summaryHeaderNormRx.test(normalizeTurkish(lines[i]))) {
      const collected: string[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        if (isSectionHeader(lines[j])) break;
        if (isPersonalInfoNoise(lines[j])) continue;
        collected.push(lines[j]);
      }
      const body = collected.join(' ').trim();
      if (body.length >= 20) return body.slice(0, 350);
    }
  }

  // Synthesize a clean summary instead of dumping personal info / contact lines
  const parts: string[] = [];
  if (fallbackParts.last_position) {
    parts.push(
      fallbackParts.last_company
        ? `${fallbackParts.last_position} (${fallbackParts.last_company})`
        : fallbackParts.last_position
    );
  }
  if (fallbackParts.experience_years > 0) {
    parts.push(`${fallbackParts.experience_years} yıl deneyim`);
  }
  if (fallbackParts.university) {
    parts.push(
      fallbackParts.department
        ? `${fallbackParts.university} — ${fallbackParts.department}`
        : fallbackParts.university
    );
  }
  if (fallbackParts.skills.length > 0) {
    parts.push(`Öne çıkan beceriler: ${fallbackParts.skills.slice(0, 5).join(', ')}`);
  }

  return parts.join(' · ').slice(0, 300);
}

export function regexParseFallback(text: string): ParsedCV {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
  const phone = extractPhone(text);
  const name = extractName(lines);

  const foundSkills = SKILL_KEYWORDS.filter((skill) => hasSkillKeyword(text, skill));
  const experienceYears = extractExperienceYears(text, lines);
  const { university, department, graduation_year } = extractUniversityAndGraduation(text, lines);
  const { last_position, last_company } = extractPositionAndCompany(lines);

  // Search top header / contact lines first for city so a university city (e.g. Eskişehir) doesn't override home city
  const headerBlock = normalizeTurkish(lines.slice(0, 12).join('\n'));
  const fullNormalized = normalizeTurkish(text);
  let location = '';
  for (const target of [headerBlock, fullNormalized]) {
    for (const city of CITIES) {
      if (hasNormalizedPhrase(target, normalizeTurkish(city))) {
        location = city;
        break;
      }
    }
    if (location) break;
  }

  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+/i);
  const portfolioMatch = text.match(
    /(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|behance\.net|dribbble\.com)\/[A-Za-z0-9\-_.]+/i
  );

  return {
    name,
    email: emailMatch ? emailMatch[0] : '',
    phone,
    location,
    university,
    department,
    graduation_year,
    skills: foundSkills,
    experience_years: experienceYears,
    last_position,
    last_company,
    languages: extractLanguages(text),
    summary: extractSummary(lines, {
      last_position,
      last_company,
      experience_years: experienceYears,
      university,
      department,
      skills: foundSkills,
    }),
    linkedin_url: normalizeUrl(linkedinMatch ? linkedinMatch[0] : '') || '',
    portfolio_url: normalizeUrl(portfolioMatch ? portfolioMatch[0] : '') || '',
  };
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
}

export function getConfiguredGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
}

export async function parseCV(text: string): Promise<ParsedCV> {
  if (!isGeminiConfigured()) {
    return regexParseFallback(text);
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const primaryModel = getConfiguredGeminiModel();
  const modelCandidates = Array.from(new Set([primaryModel, 'gemini-2.0-flash']));

  const prompt = `Aşağıdaki CV metnini analiz et ve YALNIZCA geçerli bir JSON nesnesi döndür (markdown veya açıklama ekleme).

CV:
${text.substring(0, 10000)}

JSON şeması:
{
  "name": "Adayın tam adı",
  "email": "eposta veya boş string",
  "phone": "telefon veya boş string",
  "location": "şehir/ülke veya boş string",
  "university": "yalnızca üniversite adı (ör. Marmara Üniversitesi) veya boş string",
  "department": "yalnızca bölüm adı (ör. Bilgisayar Mühendisliği) veya boş string",
  "graduation_year": "mezuniyet yılı (ör. 2022) veya boş string",
  "skills": ["beceri1", "beceri2"],
  "experience_years": 0,
  "last_position": "son pozisyon/unvan veya boş string",
  "last_company": "son şirket veya boş string",
  "languages": [{"language": "dil", "level": "seviye"}],
  "summary": "Aday hakkında 2-3 cümlelik Türkçe profesyonel özet",
  "linkedin_url": "LinkedIn profil URL'i veya boş string",
  "portfolio_url": "GitHub veya portföy URL'i veya boş string"
}

Kesin Kurallar:
- Sürücü belgesi (ehliyet), askerlik durumu, medeni hal, doğum tarihi, uyruk, kan grubu gibi kişisel bilgileri KESİNLİKLE university, department, last_position veya experience_years alanlarına yazma.
- university alanına yalnızca okul/üniversite adını yaz; bölüm, tarih, adres veya önceki satır başlıklarını ekleme.
- Bilgi yoksa boş string, 0 veya boş dizi kullan.
- experience_years toplam profesyonel iş deneyim süresidir (eğitim yıllarını sayma).
- Sadece geçerli JSON döndür.`;

  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(apiKey);

  for (const modelName of modelCandidates) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const result = await model.generateContent(prompt);
      const responseText = result.response
        .text()
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const parsed = JSON.parse(responseText) as Partial<ParsedCV>;
      const fallback = regexParseFallback(text);

      const cleanedUniversity =
        sanitizeUniversityName(parsed.university) || fallback.university;

      return {
        name: parsed.name?.trim() || fallback.name,
        email: parsed.email?.trim() || fallback.email,
        phone: parsed.phone?.trim() || fallback.phone,
        location: parsed.location?.trim() || fallback.location,
        university: cleanedUniversity,
        department: parsed.department?.trim() || fallback.department,
        graduation_year: String(parsed.graduation_year || fallback.graduation_year || '').trim(),
        skills:
          Array.isArray(parsed.skills) && parsed.skills.length > 0
            ? parsed.skills.map((s) => String(s).trim()).filter(Boolean)
            : fallback.skills,
        experience_years:
          typeof parsed.experience_years === 'number' && Number.isFinite(parsed.experience_years)
            ? parsed.experience_years
            : fallback.experience_years,
        last_position: parsed.last_position?.trim() || fallback.last_position,
        last_company: parsed.last_company?.trim() || fallback.last_company,
        languages:
          Array.isArray(parsed.languages) && parsed.languages.length > 0
            ? parsed.languages
                .filter((l) => l && typeof l.language === 'string' && l.language.trim())
                .map((l) => ({
                  language: l.language.trim(),
                  level: (l.level || 'Belirtilmemiş').trim(),
                }))
            : fallback.languages,
        summary: parsed.summary?.trim() || fallback.summary,
        linkedin_url: normalizeUrl(parsed.linkedin_url) || fallback.linkedin_url,
        portfolio_url: normalizeUrl(parsed.portfolio_url) || fallback.portfolio_url,
      };
    } catch (error) {
      console.warn(`[Parser] Gemini (${modelName}) başarısız:`, error);
    }
  }

  return regexParseFallback(text);
}
