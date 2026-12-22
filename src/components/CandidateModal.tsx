'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Candidate, Note, CandidateStatus, Language } from '@/types';
import {
  formatTurkishDate,
  getAvatarGradient,
  getInitials,
  safeReadJson,
  VALID_STATUSES,
} from '@/lib/utils';
import {
  X,
  Download,
  Mail,
  Phone,
  MapPin,
  GraduationCap,
  Briefcase,
  Globe,
  Clock,
  User,
  FileText,
  StickyNote,
  Trash2,
  ChevronDown,
  Building2,
  Calendar,
  Pencil,
  Check,
  Plus,
  ExternalLink,
  Eye,
  Linkedin,
  Link2,
} from 'lucide-react';
import { toast } from 'sonner';
import NoteEditor from './NoteEditor';
import StarRating from './StarRating';
import {
  getLocalCVFile,
  loadCachedNotes,
  saveCachedNotes,
  triggerBlobDownload,
} from '@/lib/client-store';

interface Props {
  candidateId: number | null;
  initialCandidate?: Candidate | null;
  isEphemeral?: boolean;
  onClose: () => void;
  onUpdate: (updatedCandidate?: Candidate) => void;
  onDelete: (deletedId: number) => void;
}

const STATUS_CLS: Record<CandidateStatus, string> = {
  Yeni: 'bg-blue-100 text-blue-800',
  İncelendi: 'bg-slate-200 text-slate-800',
  'Görüşme Planlandı': 'bg-amber-100 text-amber-800',
  'Teklif Yapıldı': 'bg-emerald-100 text-emerald-800',
  Reddedildi: 'bg-red-100 text-red-700',
};

type Tab = 'profile' | 'preview' | 'notes';

interface EditFormState {
  name: string;
  email: string;
  phone: string;
  location: string;
  university: string;
  department: string;
  graduation_year: string;
  experience_years: string;
  last_position: string;
  last_company: string;
  skills: string[];
  languages: Language[];
  summary: string;
  linkedin_url: string;
  portfolio_url: string;
}

function toEditForm(c: Candidate): EditFormState {
  return {
    name: c.name || '',
    email: c.email || '',
    phone: c.phone || '',
    location: c.location || '',
    university: c.university || '',
    department: c.department || '',
    graduation_year: c.graduation_year || '',
    experience_years: c.experience_years !== null ? String(c.experience_years) : '0',
    last_position: c.last_position || '',
    last_company: c.last_company || '',
    skills: [...(c.skills || [])],
    languages: (c.languages || []).map((l) => ({ ...l })),
    summary: c.summary || '',
    linkedin_url: c.linkedin_url || '',
    portfolio_url: c.portfolio_url || '',
  };
}

export default function CandidateModal({
  candidateId,
  initialCandidate,
  isEphemeral = false,
  onClose,
  onUpdate,
  onDelete,
}: Props) {
  const [candidate, setCandidate] = useState<Candidate | null>(initialCandidate || null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(!initialCandidate);
  const [tab, setTab] = useState<Tab>('profile');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showStatusDrop, setShowStatusDrop] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [form, setForm] = useState<EditFormState | null>(null);
  const [skillInput, setSkillInput] = useState('');

  // Preview mode & resolved PDF URL (works with both server and IndexedDB!)
  const [previewMode, setPreviewMode] = useState<'document' | 'text'>('document');
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  const statusDropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCandidate(initialCandidate || null);
    setNotes(candidateId && isEphemeral ? loadCachedNotes(candidateId) : []);
    setIsEditing(false);
    setConfirmDelete(false);
    setTab('profile');
    setPreviewMode('document');
    setPdfPreviewUrl(null);
    setLoading(!initialCandidate);
  }, [candidateId, initialCandidate, isEphemeral]);

  const fetchCandidateDetails = useCallback(async () => {
    if (!candidateId) return;
    try {
      const res = await fetch(`/api/candidates/${candidateId}`);
      const data = await safeReadJson<{ candidate?: Candidate; notes?: Note[] }>(res);
      if (res.ok) {
        if (data.candidate) setCandidate(data.candidate);
        const serverNotes = Array.isArray(data.notes) ? data.notes : [];
        if (isEphemeral) {
          const cached = loadCachedNotes(candidateId);
          const mergedMap = new Map<number, Note>();
          cached.forEach((n) => mergedMap.set(n.id, n));
          serverNotes.forEach((n) => mergedMap.set(n.id, n));
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          setNotes(merged);
          saveCachedNotes(candidateId, merged);
        } else {
          setNotes(serverNotes);
        }
      } else if (isEphemeral) {
        setNotes(loadCachedNotes(candidateId));
      } else if (!initialCandidate) {
        toast.error(data.error || 'Aday detayları yüklenemedi.');
      }
    } catch {
      if (isEphemeral) {
        setNotes(loadCachedNotes(candidateId));
      } else if (!initialCandidate) {
        toast.error('Aday detayları yüklenemedi.');
      }
    } finally {
      setLoading(false);
    }
  }, [candidateId, initialCandidate, isEphemeral]);

  useEffect(() => {
    fetchCandidateDetails();
  }, [fetchCandidateDetails]);

  const isPdfFile = Boolean(
    candidate?.file_name?.toLowerCase().endsWith('.pdf') ||
      candidate?.file_path?.toLowerCase().endsWith('.pdf')
  );

  // Resolve inline PDF preview URL (IndexedDB -> remote URL -> server API)
  useEffect(() => {
    if (tab !== 'preview' || !candidate || !isPdfFile) return;

    let cancelled = false;
    let createdObjectUrl: string | null = null;

    async function resolvePreview() {
      if (!candidate) return;

      // 1. Check remote cloud URL (e.g. Vercel Blob)
      if (
        candidate.file_path &&
        (candidate.file_path.startsWith('http://') || candidate.file_path.startsWith('https://'))
      ) {
        if (!cancelled) setPdfPreviewUrl(candidate.file_path);
        return;
      }

      // 2. Check IndexedDB cached original PDF first (instant & works on stateless serverless)
      const localFile = await getLocalCVFile(candidate.id);
      if (localFile && !cancelled) {
        createdObjectUrl = URL.createObjectURL(localFile.blob);
        setPdfPreviewUrl(createdObjectUrl);
        return;
      }

      // 3. Fall back to server file endpoint
      if (candidate.file_path) {
        try {
          const res = await fetch(`/api/candidates/${candidate.id}/file?inline=1`);
          if (res.ok && !cancelled) {
            const blob = await res.blob();
            createdObjectUrl = URL.createObjectURL(blob);
            setPdfPreviewUrl(createdObjectUrl);
            return;
          }
        } catch {
          // fall through to extracted text
        }
      }

      if (!cancelled) {
        setPdfPreviewUrl(null);
        if (candidate.raw_text) setPreviewMode('text');
      }
    }

    resolvePreview();

    return () => {
      cancelled = true;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [tab, candidate, isPdfFile]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showStatusDrop) {
          setShowStatusDrop(false);
        } else if (isEditing) {
          setIsEditing(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, showStatusDrop, isEditing]);

  useEffect(() => {
    if (!showStatusDrop) return;
    const onClickOutside = (e: MouseEvent) => {
      if (statusDropRef.current && !statusDropRef.current.contains(e.target as Node)) {
        setShowStatusDrop(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [showStatusDrop]);

  const handleDownloadCV = async () => {
    if (!candidate) return;
    setDownloading(true);
    const fallbackName = candidate.file_name || `${candidate.name.replace(/\s+/g, '_')}_CV.pdf`;

    try {
      // 1. Remote URL (Vercel Blob)
      if (
        candidate.file_path &&
        (candidate.file_path.startsWith('http://') || candidate.file_path.startsWith('https://'))
      ) {
        try {
          const res = await fetch(candidate.file_path);
          if (res.ok) {
            const blob = await res.blob();
            triggerBlobDownload(blob, fallbackName);
            return;
          }
        } catch {
          window.open(candidate.file_path, '_blank', 'noopener,noreferrer');
          return;
        }
      }

      // 2. Try server file route
      if (candidate.file_path) {
        try {
          const res = await fetch(`/api/candidates/${candidate.id}/file`);
          if (res.ok) {
            const blob = await res.blob();
            triggerBlobDownload(blob, fallbackName);
            return;
          }
        } catch {
          // Fall through to IndexedDB
        }
      }

      // 3. Try local IndexedDB original file (works on stateless Vercel serverless!)
      const localFile = await getLocalCVFile(candidate.id);
      if (localFile) {
        triggerBlobDownload(localFile.blob, localFile.fileName || fallbackName);
        return;
      }

      // 4. Last-resort fallback: download extracted CV text if available
      if (candidate.raw_text) {
        const txtBlob = new Blob([candidate.raw_text], { type: 'text/plain;charset=utf-8' });
        const txtName = `${candidate.name.replace(/\s+/g, '_')}_CV.txt`;
        triggerBlobDownload(txtBlob, txtName);
        toast.info('Orijinal dosya geçici depolamada bulunamadı; çıkarılan CV metni indirildi.');
        return;
      }

      toast.error('CV dosyası bulunamadı. Lütfen CV dosyasını tekrar yükleyin.');
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPreviewTab = async () => {
    if (!candidate) return;
    if (pdfPreviewUrl) {
      window.open(pdfPreviewUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const localFile = await getLocalCVFile(candidate.id);
    if (localFile) {
      const url = URL.createObjectURL(localFile.blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return;
    }
    if (candidate.file_path) {
      window.open(`/api/candidates/${candidate.id}/file?inline=1`, '_blank', 'noopener,noreferrer');
    }
  };

  const updateStatus = async (status: CandidateStatus) => {
    if (!candidate || candidate.status === status) {
      setShowStatusDrop(false);
      return;
    }
    const previous = candidate;
    setUpdatingStatus(true);
    setShowStatusDrop(false);

    const optimistic = { ...candidate, status, updated_at: new Date().toISOString() };
    setCandidate(optimistic);

    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await safeReadJson<{ candidate?: Candidate }>(res);
      if (res.ok && data.candidate) {
        setCandidate(data.candidate);
        onUpdate(data.candidate);
        toast.success(`Durum güncellendi: ${status}`);
        return;
      }
      if (isEphemeral && res.status === 404) {
        onUpdate(optimistic);
        toast.success(`Durum güncellendi: ${status}`);
        return;
      }
      throw new Error(data.error || 'Durum güncellenemedi.');
    } catch (err) {
      setCandidate(previous);
      toast.error(err instanceof Error ? err.message : 'Durum güncellenemedi.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const updateRating = async (rating: number | null) => {
    if (!candidate) return;
    const previous = candidate;
    const optimistic = { ...candidate, rating, updated_at: new Date().toISOString() };
    setCandidate(optimistic);

    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating }),
      });
      const data = await safeReadJson<{ candidate?: Candidate }>(res);
      if (res.ok && data.candidate) {
        setCandidate(data.candidate);
        onUpdate(data.candidate);
        return;
      }
      if (isEphemeral && res.status === 404) {
        onUpdate(optimistic);
        return;
      }
      throw new Error(data.error || 'Puan güncellenemedi.');
    } catch (err) {
      setCandidate(previous);
      toast.error(err instanceof Error ? err.message : 'Puan güncellenemedi.');
    }
  };

  const startEditing = () => {
    if (!candidate) return;
    setForm(toEditForm(candidate));
    setSkillInput('');
    setTab('profile');
    setIsEditing(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidate || !form) return;
    if (form.name.trim().length < 2) {
      toast.error('Aday adı en az 2 karakter olmalıdır.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      location: form.location.trim() || null,
      university: form.university.trim() || null,
      department: form.department.trim() || null,
      graduation_year: form.graduation_year.trim() || null,
      experience_years: form.experience_years ? Number(form.experience_years) : 0,
      last_position: form.last_position.trim() || null,
      last_company: form.last_company.trim() || null,
      skills: form.skills,
      languages: form.languages.filter((l) => l.language.trim()),
      summary: form.summary.trim() || null,
      linkedin_url: form.linkedin_url.trim() || null,
      portfolio_url: form.portfolio_url.trim() || null,
    };

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await safeReadJson<{ candidate?: Candidate }>(res);
      if (res.ok && data.candidate) {
        setCandidate(data.candidate);
        onUpdate(data.candidate);
        setIsEditing(false);
        toast.success('Aday profili güncellendi.');
        return;
      }
      if (isEphemeral && res.status === 404) {
        const localUpdated: Candidate = {
          ...candidate,
          ...payload,
          updated_at: new Date().toISOString(),
        };
        setCandidate(localUpdated);
        onUpdate(localUpdated);
        setIsEditing(false);
        toast.success('Aday profili güncellendi.');
        return;
      }
      throw new Error(data.error || 'Profil güncellenemedi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Profil güncellenemedi.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!candidate) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/candidates/${candidate.id}`, { method: 'DELETE' });
      const data = await safeReadJson(res);
      if (res.ok || (isEphemeral && res.status === 404)) {
        toast.success(`"${candidate.name}" silindi.`);
        onDelete(candidate.id);
        onClose();
        return;
      }
      throw new Error(data.error || 'Silinemedi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Aday silinemedi.');
    } finally {
      setDeleting(false);
    }
  };

  const handleNotesChange = (updatedNotes: Note[]) => {
    setNotes(updatedNotes);
    if (candidate) {
      if (isEphemeral) {
        saveCachedNotes(candidate.id, updatedNotes);
      }
      const next = { ...candidate, note_count: updatedNotes.length };
      setCandidate(next);
      onUpdate(next);
    }
  };

  const addEditSkill = () => {
    if (!form) return;
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    if (!form.skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setForm({ ...form, skills: [...form.skills, trimmed] });
    }
    setSkillInput('');
  };

  if (!candidateId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={candidate ? `${candidate.name} profili` : 'Aday profili'}
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {loading && !candidate && (
          <div className="flex-1 flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {candidate && (
          <>
            {/* Header */}
            <div className="bg-gradient-to-r from-slate-800 to-slate-900 p-5 sm:p-6 text-white flex-shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br ${getAvatarGradient(
                      candidate.name
                    )} flex items-center justify-center flex-shrink-0 shadow-lg`}
                  >
                    <span className="text-white font-bold text-lg sm:text-xl">
                      {getInitials(candidate.name)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-bold truncate">{candidate.name}</h2>
                    {candidate.last_position && (
                      <p className="text-slate-300 text-sm mt-0.5 truncate">
                        {candidate.last_position}
                        {candidate.last_company && (
                          <span className="text-slate-400"> @ {candidate.last_company}</span>
                        )}
                      </p>
                    )}
                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                      {candidate.location && (
                        <span className="flex items-center gap-1 text-xs text-slate-300">
                          <MapPin className="w-3 h-3" />
                          {candidate.location}
                        </span>
                      )}
                      {!!candidate.experience_years && (
                        <span className="flex items-center gap-1 text-xs text-slate-300">
                          <Clock className="w-3 h-3" />
                          {candidate.experience_years} yıl
                        </span>
                      )}
                      <StarRating value={candidate.rating} onChange={updateRating} size="sm" dark />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap flex-shrink-0">
                  {/* Status dropdown */}
                  <div className="relative" ref={statusDropRef}>
                    <button
                      type="button"
                      onClick={() => setShowStatusDrop(!showStatusDrop)}
                      disabled={updatingStatus}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium ${
                        STATUS_CLS[candidate.status]
                      }`}
                    >
                      {updatingStatus && (
                        <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      )}
                      {candidate.status}
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    {showStatusDrop && (
                      <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-20 overflow-hidden">
                        {VALID_STATUSES.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => updateStatus(s)}
                            className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                              candidate.status === s
                                ? 'bg-blue-50 text-blue-700 font-medium'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Edit button */}
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={startEditing}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium text-white transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Düzenle
                    </button>
                  )}

                  {/* Download CV */}
                  {(candidate.file_path || candidate.file_name || candidate.raw_text) && (
                    <button
                      type="button"
                      onClick={handleDownloadCV}
                      disabled={downloading}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      <span className="hidden sm:inline">
                        {downloading ? 'İndiriliyor...' : 'CV İndir'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Modalı kapat"
                    className="p-1.5 hover:bg-white/10 rounded-lg transition-colors ml-auto sm:ml-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex gap-1 mt-5 overflow-x-auto">
                {[
                  { id: 'profile' as Tab, label: isEditing ? 'Profili Düzenle' : 'Profil', Icon: User },
                  { id: 'preview' as Tab, label: 'CV Önizleme', Icon: Eye },
                  {
                    id: 'notes' as Tab,
                    label: `Notlar${notes.length > 0 ? ` (${notes.length})` : ''}`,
                    Icon: StickyNote,
                  },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      if (id !== 'profile') setIsEditing(false);
                      setTab(id);
                    }}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                      tab === id ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {tab === 'profile' && isEditing && form && (
                <form onSubmit={saveEdit} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="label">Ad Soyad *</label>
                      <input
                        className="input"
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">E-posta</label>
                      <input
                        type="email"
                        className="input"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Telefon</label>
                      <input
                        className="input"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Şehir / Lokasyon</label>
                      <input
                        className="input"
                        value={form.location}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Son Pozisyon</label>
                      <input
                        className="input"
                        value={form.last_position}
                        onChange={(e) => setForm({ ...form, last_position: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Son Şirket</label>
                      <input
                        className="input"
                        value={form.last_company}
                        onChange={(e) => setForm({ ...form, last_company: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Deneyim (Yıl)</label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={60}
                        className="input"
                        value={form.experience_years}
                        onChange={(e) => setForm({ ...form, experience_years: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Mezuniyet Yılı</label>
                      <input
                        className="input"
                        value={form.graduation_year}
                        onChange={(e) => setForm({ ...form, graduation_year: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Üniversite</label>
                      <input
                        className="input"
                        value={form.university}
                        onChange={(e) => setForm({ ...form, university: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Bölüm</label>
                      <input
                        className="input"
                        value={form.department}
                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">LinkedIn URL</label>
                      <input
                        className="input"
                        placeholder="https://linkedin.com/in/..."
                        value={form.linkedin_url}
                        onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">GitHub / Portföy URL</label>
                      <input
                        className="input"
                        placeholder="https://github.com/..."
                        value={form.portfolio_url}
                        onChange={(e) => setForm({ ...form, portfolio_url: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Skills editor */}
                  <div>
                    <label className="label">Beceriler</label>
                    <div className="flex gap-2">
                      <input
                        className="input"
                        placeholder="Yeni beceri ekle..."
                        value={skillInput}
                        onChange={(e) => setSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addEditSkill();
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={addEditSkill}
                        className="btn-secondary flex items-center gap-1 text-sm whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" /> Ekle
                      </button>
                    </div>
                    {form.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {form.skills.map((s) => (
                          <span
                            key={s}
                            onClick={() =>
                              setForm({ ...form, skills: form.skills.filter((x) => x !== s) })
                            }
                            className="skill-badge gap-1 cursor-pointer hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                          >
                            {s}
                            <X className="w-3 h-3" />
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Languages editor */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="label mb-0">Diller</label>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            languages: [...form.languages, { language: '', level: 'Orta' }],
                          })
                        }
                        className="text-xs text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Dil Ekle
                      </button>
                    </div>
                    <div className="space-y-2">
                      {form.languages.map((lang, idx) => (
                        <div key={idx} className="flex gap-2 items-center">
                          <input
                            className="input"
                            placeholder="Dil"
                            value={lang.language}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                languages: form.languages.map((l, i) =>
                                  i === idx ? { ...l, language: e.target.value } : l
                                ),
                              })
                            }
                          />
                          <input
                            className="input"
                            placeholder="Seviye"
                            value={lang.level}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                languages: form.languages.map((l, i) =>
                                  i === idx ? { ...l, level: e.target.value } : l
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            aria-label="Dili kaldır"
                            onClick={() =>
                              setForm({
                                ...form,
                                languages: form.languages.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Summary */}
                  <div>
                    <label className="label">Özet</label>
                    <textarea
                      className="input resize-none"
                      rows={4}
                      value={form.summary}
                      onChange={(e) => setForm({ ...form, summary: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="btn-secondary text-sm"
                    >
                      İptal
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="btn-primary flex items-center gap-1.5 text-sm"
                    >
                      <Check className="w-4 h-4" />
                      {savingEdit ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'profile' && !isEditing && (
                <div className="space-y-6">
                  {/* Summary */}
                  {candidate.summary && (
                    <div>
                      <h3 className="label flex items-center gap-1.5 mb-2">Özet</h3>
                      <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-xl p-4 border border-slate-100">
                        {candidate.summary}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Contact */}
                    <div>
                      <h3 className="label flex items-center gap-1.5 mb-3">
                        <User className="w-3.5 h-3.5" />
                        İletişim & Bağlantılar
                      </h3>
                      <div className="space-y-2.5">
                        {candidate.email && (
                          <div className="flex items-center gap-2.5 text-sm">
                            <div className="w-8 h-8 bg-blue-50 rounded-lg flex items-center justify-center flex-shrink-0">
                              <Mail className="w-4 h-4 text-blue-500" />
                            </div>
                            <a
                              href={`mailto:${candidate.email}`}
                              className="text-blue-600 hover:underline truncate"
                            >
                              {candidate.email}
                            </a>
                          </div>
                        )}
                        {candidate.phone && (
                          <div className="flex items-center gap-2.5 text-sm">
                            <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center flex-shrink-0">
                              <Phone className="w-4 h-4 text-emerald-600" />
                            </div>
                            <a
                              href={`tel:${candidate.phone}`}
                              className="text-slate-700 hover:text-blue-600"
                            >
                              {candidate.phone}
                            </a>
                          </div>
                        )}
                        {candidate.location && (
                          <div className="flex items-center gap-2.5 text-sm">
                            <div className="w-8 h-8 bg-rose-50 rounded-lg flex items-center justify-center flex-shrink-0">
                              <MapPin className="w-4 h-4 text-rose-500" />
                            </div>
                            <span className="text-slate-700">{candidate.location}</span>
                          </div>
                        )}
                        {candidate.linkedin_url && (
                          <div className="flex items-center gap-2.5 text-sm">
                            <div className="w-8 h-8 bg-sky-50 rounded-lg flex items-center justify-center flex-shrink-0">
                              <Linkedin className="w-4 h-4 text-sky-600" />
                            </div>
                            <a
                              href={candidate.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-700 hover:underline truncate inline-flex items-center gap-1"
                            >
                              LinkedIn Profili
                              <ExternalLink className="w-3 h-3 flex-shrink-0" />
                            </a>
                          </div>
                        )}
                        {candidate.portfolio_url && (
                          <div className="flex items-center gap-2.5 text-sm">
                            <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
                              <Link2 className="w-4 h-4 text-slate-600" />
                            </div>
                            <a
                              href={candidate.portfolio_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-700 hover:text-blue-600 hover:underline truncate inline-flex items-center gap-1"
                            >
                              Portföy / GitHub
                              <ExternalLink className="w-3 h-3 flex-shrink-0" />
                            </a>
                          </div>
                        )}
                        {!candidate.email &&
                          !candidate.phone &&
                          !candidate.location &&
                          !candidate.linkedin_url &&
                          !candidate.portfolio_url && (
                            <p className="text-sm text-slate-400 italic">
                              İletişim bilgisi bulunamadı
                            </p>
                          )}
                      </div>
                    </div>

                    {/* Education */}
                    <div>
                      <h3 className="label flex items-center gap-1.5 mb-3">
                        <GraduationCap className="w-3.5 h-3.5" />
                        Eğitim
                      </h3>
                      <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3.5">
                        {candidate.university ? (
                          <p className="font-semibold text-indigo-950 text-sm">
                            {candidate.university}
                          </p>
                        ) : (
                          <p className="text-slate-400 text-sm italic">Üniversite bulunamadı</p>
                        )}
                        {candidate.department && (
                          <p className="text-indigo-700 text-sm mt-0.5">{candidate.department}</p>
                        )}
                        {candidate.graduation_year && (
                          <div className="flex items-center gap-1 mt-1.5">
                            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                            <span className="text-xs text-indigo-600">
                              Mezuniyet: {candidate.graduation_year}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Experience */}
                    <div>
                      <h3 className="label flex items-center gap-1.5 mb-3">
                        <Briefcase className="w-3.5 h-3.5" />
                        Deneyim
                      </h3>
                      <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-3.5 space-y-1.5">
                        {!!candidate.experience_years && (
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-amber-600" />
                            <span className="font-semibold text-amber-950 text-sm">
                              {candidate.experience_years} yıl deneyim
                            </span>
                          </div>
                        )}
                        {candidate.last_position && (
                          <p className="text-amber-900 text-sm font-medium">
                            {candidate.last_position}
                          </p>
                        )}
                        {candidate.last_company && (
                          <div className="flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-amber-600" />
                            <span className="text-amber-800 text-sm">{candidate.last_company}</span>
                          </div>
                        )}
                        {!candidate.experience_years && !candidate.last_position && (
                          <p className="text-slate-400 text-sm italic">Deneyim bilgisi bulunamadı</p>
                        )}
                      </div>
                    </div>

                    {/* Languages */}
                    {candidate.languages?.length > 0 && (
                      <div>
                        <h3 className="label flex items-center gap-1.5 mb-3">
                          <Globe className="w-3.5 h-3.5" />
                          Diller
                        </h3>
                        <div className="space-y-2">
                          {candidate.languages.map((lang, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between bg-slate-50 border border-slate-100 rounded-lg px-3 py-2"
                            >
                              <span className="text-sm font-medium text-slate-700">
                                {lang.language}
                              </span>
                              <span className="text-xs text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                {lang.level}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Skills */}
                  {candidate.skills?.length > 0 && (
                    <div>
                      <h3 className="label flex items-center gap-1.5 mb-3">
                        <FileText className="w-3.5 h-3.5" />
                        Beceriler
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {candidate.skills.map((s, i) => (
                          <span key={i} className="skill-badge">
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Original File Info */}
                  {candidate.file_name && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 bg-red-50 rounded-lg flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4 text-red-500" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-700 truncate">
                            {candidate.file_name}
                          </p>
                          <p className="text-xs text-slate-400">Orijinal CV dosyası</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => setTab('preview')}
                          className="btn-secondary flex items-center gap-1.5 text-sm py-1.5"
                        >
                          <Eye className="w-4 h-4" />
                          Önizle
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadCV}
                          disabled={downloading}
                          className="btn-primary flex items-center gap-1.5 text-sm py-1.5"
                        >
                          <Download className="w-4 h-4" />
                          {downloading ? 'İndiriliyor...' : 'İndir'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'preview' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      {isPdfFile && pdfPreviewUrl && (
                        <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs font-medium">
                          <button
                            type="button"
                            onClick={() => setPreviewMode('document')}
                            className={`px-3 py-1.5 transition-colors ${
                              previewMode === 'document'
                                ? 'bg-blue-50 text-blue-700'
                                : 'text-slate-500 hover:bg-slate-50'
                            }`}
                          >
                            PDF Görünümü
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewMode('text')}
                            className={`px-3 py-1.5 transition-colors ${
                              previewMode === 'text'
                                ? 'bg-blue-50 text-blue-700'
                                : 'text-slate-500 hover:bg-slate-50'
                            }`}
                          >
                            Çıkarılan Metin
                          </button>
                        </div>
                      )}
                      {candidate.file_name && (
                        <span className="text-xs text-slate-500 truncate max-w-xs">
                          {candidate.file_name}
                        </span>
                      )}
                    </div>
                    {(candidate.file_path || candidate.file_name || candidate.raw_text) && (
                      <div className="flex items-center gap-2">
                        {isPdfFile && pdfPreviewUrl && (
                          <button
                            type="button"
                            onClick={handleOpenPreviewTab}
                            className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Yeni Sekmede Aç
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleDownloadCV}
                          disabled={downloading}
                          className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {downloading ? 'İndiriliyor...' : 'İndir'}
                        </button>
                      </div>
                    )}
                  </div>

                  {isPdfFile && pdfPreviewUrl && previewMode === 'document' ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100 h-[55vh]">
                      <iframe
                        src={pdfPreviewUrl}
                        title={`${candidate.name} CV Önizleme`}
                        className="w-full h-full"
                      />
                    </div>
                  ) : candidate.raw_text ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 max-h-[55vh] overflow-y-auto">
                      <pre className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                        {candidate.raw_text}
                      </pre>
                    </div>
                  ) : (
                    <div className="text-center py-12 bg-slate-50 border border-slate-200 rounded-xl">
                      <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-600">
                        Önizlenebilir CV içeriği bulunamadı
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        {candidate.file_path
                          ? 'Dosyayı indirip görüntüleyebilirsiniz.'
                          : 'Bu aday manuel olarak eklendiği için CV dosyası bulunmuyor.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {tab === 'notes' && (
                <NoteEditor
                  candidateId={candidate.id}
                  notes={notes}
                  isEphemeral={isEphemeral}
                  onNotesChange={handleNotesChange}
                />
              )}
            </div>

            {/* Footer */}
            <div className="flex-shrink-0 border-t border-slate-100 px-5 sm:px-6 py-4 flex justify-between items-center gap-3 bg-slate-50/80">
              {confirmDelete ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-red-700">
                    &quot;{candidate.name}&quot; kalıcı olarak silinsin mi?
                  </span>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
                  >
                    {deleting ? 'Siliniyor...' : 'Evet, Sil'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="btn-secondary text-xs py-1.5 px-3"
                  >
                    Vazgeç
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={deleting}
                  className="btn-danger flex items-center gap-2 text-sm"
                >
                  <Trash2 className="w-4 h-4" />
                  Adayı Sil
                </button>
              )}
              <span className="text-xs text-slate-400 whitespace-nowrap">
                Kayıt:{' '}
                {formatTurkishDate(candidate.created_at, {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
