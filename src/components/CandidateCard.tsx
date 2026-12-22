'use client';

import { Candidate, CandidateStatus } from '@/types';
import { formatTurkishDate, getAvatarGradient, getInitials } from '@/lib/utils';
import {
  GraduationCap,
  MapPin,
  Clock,
  Mail,
  ChevronRight,
  StickyNote,
  Check,
} from 'lucide-react';
import StarRating from './StarRating';

interface Props {
  candidate: Candidate;
  onClick: () => void;
  selected?: boolean;
  onToggleSelect?: (id: number) => void;
}

const STATUS_CFG: Record<CandidateStatus, { label: string; cls: string; dot: string }> = {
  Yeni: {
    label: 'Yeni',
    cls: 'bg-blue-50 text-blue-700 border-blue-200',
    dot: 'bg-blue-500',
  },
  İncelendi: {
    label: 'İncelendi',
    cls: 'bg-slate-50 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
  'Görüşme Planlandı': {
    label: 'Görüşme',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
  },
  'Teklif Yapıldı': {
    label: 'Teklif',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  Reddedildi: {
    label: 'Reddedildi',
    cls: 'bg-red-50 text-red-600 border-red-200',
    dot: 'bg-red-400',
  },
};

export default function CandidateCard({
  candidate,
  onClick,
  selected = false,
  onToggleSelect,
}: Props) {
  const s = STATUS_CFG[candidate.status] || STATUS_CFG['Yeni'];
  const displaySkills = (candidate.skills || []).slice(0, 4);
  const extra = (candidate.skills || []).length - 4;

  return (
    <div
      onClick={onClick}
      className={`card p-5 cursor-pointer hover:shadow-md transition-all duration-200 group flex flex-col justify-between ${
        selected
          ? 'border-blue-500 ring-2 ring-blue-100 bg-blue-50/20'
          : 'hover:border-blue-200'
      }`}
    >
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {onToggleSelect && (
              <button
                type="button"
                aria-label={`${candidate.name} seç`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelect(candidate.id);
                }}
                className={`w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 transition-colors ${
                  selected
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-300 bg-white text-transparent hover:border-blue-400'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            )}
            <div
              className={`w-11 h-11 rounded-xl bg-gradient-to-br ${getAvatarGradient(
                candidate.name
              )} flex items-center justify-center flex-shrink-0`}
            >
              <span className="text-white font-semibold text-sm">
                {getInitials(candidate.name)}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900 truncate group-hover:text-blue-700 transition-colors">
                {candidate.name}
              </h3>
              {candidate.last_position && (
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {candidate.last_position}
                  {candidate.last_company && ` · ${candidate.last_company}`}
                </p>
              )}
            </div>
          </div>
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium flex-shrink-0 ${s.cls}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
            {s.label}
          </div>
        </div>

        {/* Rating row if rated */}
        {!!candidate.rating && (
          <div className="mb-3">
            <StarRating value={candidate.rating} readOnly size="sm" />
          </div>
        )}

        {/* Info */}
        <div className="space-y-1.5 mb-4">
          {candidate.university && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <GraduationCap className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
              <span className="truncate">{candidate.university}</span>
              {candidate.department && (
                <span className="text-slate-400 truncate">· {candidate.department}</span>
              )}
            </div>
          )}
          {!!candidate.experience_years && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Clock className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
              <span>{candidate.experience_years} yıl deneyim</span>
            </div>
          )}
          {candidate.location && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
              <span className="truncate">{candidate.location}</span>
            </div>
          )}
          {candidate.email && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Mail className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
              <span className="truncate">{candidate.email}</span>
            </div>
          )}
        </div>

        {/* Skills */}
        {displaySkills.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {displaySkills.map((skill, i) => (
              <span key={i} className="skill-badge">
                {skill}
              </span>
            ))}
            {extra > 0 && (
              <span className="badge bg-slate-100 text-slate-500 border border-slate-200">
                +{extra}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between mt-4 pt-3.5 border-t border-slate-100">
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>{formatTurkishDate(candidate.created_at)}</span>
          {!!candidate.note_count && candidate.note_count > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-md font-medium">
              <StickyNote className="w-3 h-3" />
              {candidate.note_count}
            </span>
          )}
        </div>
        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
      </div>
    </div>
  );
}
