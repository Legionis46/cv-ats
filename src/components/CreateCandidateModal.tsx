'use client';

import { useEffect, useState } from 'react';
import { Candidate, CandidateStatus, Language } from '@/types';
import { VALID_STATUSES, safeReadJson } from '@/lib/utils';
import { Plus, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import StarRating from './StarRating';

interface CreateCandidateModalProps {
  onClose: () => void;
  onCreated: (candidate: Candidate) => void;
}

export default function CreateCandidateModal({
  onClose,
  onCreated,
}: CreateCandidateModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [lastPosition, setLastPosition] = useState('');
  const [lastCompany, setLastCompany] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [university, setUniversity] = useState('');
  const [department, setDepartment] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
  const [status, setStatus] = useState<CandidateStatus>('Yeni');
  const [rating, setRating] = useState<number | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [languages, setLanguages] = useState<Language[]>([]);
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const addSkill = () => {
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    if (!skills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setSkills((prev) => [...prev, trimmed]);
    }
    setSkillInput('');
  };

  const addLanguage = () => {
    setLanguages((prev) => [...prev, { language: '', level: 'Orta' }]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error('Lütfen geçerli bir ad soyad girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/candidates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          location: location.trim() || null,
          last_position: lastPosition.trim() || null,
          last_company: lastCompany.trim() || null,
          experience_years: experienceYears ? Number(experienceYears) : 0,
          university: university.trim() || null,
          department: department.trim() || null,
          graduation_year: graduationYear.trim() || null,
          status,
          rating,
          skills,
          languages: languages.filter((l) => l.language.trim()),
          linkedin_url: linkedinUrl.trim() || null,
          portfolio_url: portfolioUrl.trim() || null,
          summary: summary.trim() || null,
        }),
      });

      const data = await safeReadJson<{ candidate?: Candidate; duplicateOf?: { name: string } | null }>(res);
      if (!res.ok || !data.candidate) throw new Error(data.error || 'Aday oluşturulamadı.');

      if (data.duplicateOf) {
        toast.warning(`"${data.candidate.name}" eklendi`, {
          description: `Not: Aynı e-posta ile "${data.duplicateOf.name}" kaydı da mevcut.`,
        });
      } else {
        toast.success(`"${data.candidate.name}" aday havuzuna eklendi.`);
      }

      onCreated(data.candidate);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Aday eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-blue-600 text-white rounded-xl flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">Manuel Aday Ekle</h2>
              <p className="text-xs text-slate-500">CV dosyası olmadan yeni aday profili oluştur</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Ad Soyad *</label>
              <input
                className="input"
                required
                placeholder="Örn. Zeynep Kaya"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="label">E-posta</label>
              <input
                type="email"
                className="input"
                placeholder="zeynep@ornek.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Telefon</label>
              <input
                className="input"
                placeholder="+90 555 000 00 00"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Şehir / Lokasyon</label>
              <input
                className="input"
                placeholder="İstanbul"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Son Pozisyon</label>
              <input
                className="input"
                placeholder="Senior Frontend Developer"
                value={lastPosition}
                onChange={(e) => setLastPosition(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Son Şirket</label>
              <input
                className="input"
                placeholder="Tech A.Ş."
                value={lastCompany}
                onChange={(e) => setLastCompany(e.target.value)}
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
                placeholder="3"
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Durum</label>
              <select
                className="input"
                value={status}
                onChange={(e) => setStatus(e.target.value as CandidateStatus)}
              >
                {VALID_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Üniversite</label>
              <input
                className="input"
                placeholder="İTÜ / ODTÜ / Boğaziçi..."
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Bölüm</label>
              <input
                className="input"
                placeholder="Bilgisayar Mühendisliği"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Mezuniyet Yılı</label>
              <input
                className="input"
                placeholder="2021"
                value={graduationYear}
                onChange={(e) => setGraduationYear(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Değerlendirme Puanı</label>
              <div className="h-[38px] flex items-center px-3 border border-slate-200 rounded-lg bg-white">
                <StarRating value={rating} onChange={setRating} size="md" />
                <span className="text-xs text-slate-400 ml-2">
                  {rating ? `${rating}/5` : 'Puan verilmedi'}
                </span>
              </div>
            </div>
          </div>

          {/* Skills */}
          <div>
            <label className="label">Beceriler</label>
            <div className="flex gap-2">
              <input
                className="input"
                placeholder="Beceri yazıp Enter'a basın (ör. React, TypeScript)..."
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
              />
              <button
                type="button"
                onClick={addSkill}
                className="btn-secondary flex items-center gap-1 text-sm whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Ekle
              </button>
            </div>
            {skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {skills.map((s) => (
                  <span
                    key={s}
                    className="skill-badge gap-1 cursor-pointer hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                    onClick={() => setSkills((prev) => prev.filter((x) => x !== s))}
                  >
                    {s}
                    <X className="w-3 h-3" />
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Languages */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="label mb-0">Diller</label>
              <button
                type="button"
                onClick={addLanguage}
                className="text-xs text-blue-600 hover:text-blue-700 font-medium flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Dil Ekle
              </button>
            </div>
            {languages.length > 0 && (
              <div className="space-y-2">
                {languages.map((lang, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      className="input"
                      placeholder="Dil (ör. İngilizce)"
                      value={lang.language}
                      onChange={(e) =>
                        setLanguages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, language: e.target.value } : item
                          )
                        )
                      }
                    />
                    <input
                      className="input"
                      placeholder="Seviye (ör. C1 / İleri)"
                      value={lang.level}
                      onChange={(e) =>
                        setLanguages((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, level: e.target.value } : item
                          )
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setLanguages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Dili sil"
                      className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">LinkedIn URL</label>
              <input
                className="input"
                placeholder="https://linkedin.com/in/..."
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
              />
            </div>
            <div>
              <label className="label">GitHub / Portföy URL</label>
              <input
                className="input"
                placeholder="https://github.com/..."
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
              />
            </div>
          </div>

          {/* Summary */}
          <div>
            <label className="label">Özet</label>
            <textarea
              className="input resize-none"
              rows={3}
              placeholder="Adayın kısa özgeçmişi ve öne çıkan nitelikleri..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>
          </div>

          <div className="flex-shrink-0 flex justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50">
            <button type="button" onClick={onClose} className="btn-secondary text-sm">
              İptal
            </button>
            <button type="submit" disabled={submitting} className="btn-primary text-sm">
              {submitting ? 'Kaydediliyor...' : 'Adayı Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
