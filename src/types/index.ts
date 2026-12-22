export type CandidateStatus =
  | 'Yeni'
  | 'İncelendi'
  | 'Görüşme Planlandı'
  | 'Teklif Yapıldı'
  | 'Reddedildi';

export type SortOption =
  | 'newest'
  | 'oldest'
  | 'experience_desc'
  | 'experience_asc'
  | 'rating_desc'
  | 'name_asc';

export interface Language {
  language: string;
  level: string;
}

export interface Candidate {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  location: string | null;
  university: string | null;
  department: string | null;
  graduation_year: string | null;
  skills: string[];
  experience_years: number | null;
  last_position: string | null;
  last_company: string | null;
  languages: Language[];
  summary: string | null;
  status: CandidateStatus;
  rating: number | null;
  linkedin_url: string | null;
  portfolio_url: string | null;
  raw_text: string | null;
  file_path: string | null;
  file_name: string | null;
  created_at: string;
  updated_at: string;
  note_count?: number;
}

export type CandidateCreateInput = Omit<
  Candidate,
  'id' | 'created_at' | 'updated_at' | 'note_count'
>;

export type CandidateUpdateInput = Partial<
  Omit<Candidate, 'id' | 'created_at' | 'updated_at' | 'note_count' | 'file_path' | 'file_name'>
>;

export interface Note {
  id: number;
  candidate_id: number;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface CandidateWithNotes extends Candidate {
  notes: Note[];
}

export interface ParsedCV {
  name: string;
  email: string;
  phone: string;
  location: string;
  university: string;
  department: string;
  graduation_year: string;
  skills: string[];
  experience_years: number;
  last_position: string;
  last_company: string;
  languages: Language[];
  summary: string;
  linkedin_url: string;
  portfolio_url: string;
}

export interface FilterParams {
  search?: string;
  university?: string;
  department?: string;
  location?: string;
  skills?: string[];
  min_experience?: number;
  max_experience?: number;
  min_rating?: number;
  status?: CandidateStatus;
  sort?: SortOption;
}

export interface CandidateStats {
  total: number;
  new: number;
  reviewed: number;
  interview: number;
  offer: number;
  rejected: number;
}

export interface SystemInfo {
  storage: 'turso' | 'local-json' | 'serverless-ephemeral';
  ai: 'gemini' | 'regex';
  blob: 'vercel-blob' | 'local-disk';
  geminiModel: string | null;
}
