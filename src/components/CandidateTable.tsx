'use client';

import { Candidate, CandidateStatus } from '@/types';
import {
  formatTurkishDate,
  getAvatarGradient,
  getInitials,
  VALID_STATUSES,
} from '@/lib/utils';
import { Check, StickyNote } from 'lucide-react';
import StarRating from './StarRating';

interface CandidateTableProps {
  candidates: Candidate[];
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onToggleSelectAll: () => void;
  onSelectCandidate: (id: number) => void;
  onQuickStatusChange: (id: number, status: CandidateStatus) => void;
}

const STATUS_SELECT_CLS: Record<CandidateStatus, string> = {
  Yeni: 'bg-blue-50 text-blue-700 border-blue-200',
  İncelendi: 'bg-slate-50 text-slate-700 border-slate-200',
  'Görüşme Planlandı': 'bg-amber-50 text-amber-700 border-amber-200',
  'Teklif Yapıldı': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Reddedildi: 'bg-red-50 text-red-700 border-red-200',
};

export default function CandidateTable({
  candidates,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onSelectCandidate,
  onQuickStatusChange,
}: CandidateTableProps) {
  const allSelected =
    candidates.length > 0 && candidates.every((c) => selectedIds.has(c.id));

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <th className="py-3 pl-4 pr-2 w-10">
                <button
                  type="button"
                  onClick={onToggleSelectAll}
                  aria-label="Tümünü seç"
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                    allSelected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-300 bg-white text-transparent hover:border-blue-400'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </th>
              <th className="py-3 px-3">Aday</th>
              <th className="py-3 px-3">Eğitim</th>
              <th className="py-3 px-3">Deneyim & Şehir</th>
              <th className="py-3 px-3">Beceriler</th>
              <th className="py-3 px-3">Puan</th>
              <th className="py-3 px-3">Durum</th>
              <th className="py-3 pl-3 pr-4 text-right">Tarih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {candidates.map((c) => {
              const isSelected = selectedIds.has(c.id);
              return (
                <tr
                  key={c.id}
                  onClick={() => onSelectCandidate(c.id)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td
                    className="py-3 pl-4 pr-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(c.id);
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`${c.name} seç`}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 bg-white text-transparent hover:border-blue-400'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-3 min-w-[180px]">
                      <div
                        className={`w-9 h-9 rounded-lg bg-gradient-to-br ${getAvatarGradient(
                          c.name
                        )} flex items-center justify-center flex-shrink-0`}
                      >
                        <span className="text-white font-semibold text-xs">
                          {getInitials(c.name)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate max-w-[200px]">
                          {c.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate max-w-[200px]">
                          {c.last_position || c.email || 'Bilgi yok'}
                          {c.last_company ? ` · ${c.last_company}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 max-w-[200px]">
                    {c.university ? (
                      <>
                        <p className="text-slate-700 text-xs font-medium truncate">
                          {c.university}
                        </p>
                        {c.department && (
                          <p className="text-slate-400 text-xs truncate">{c.department}</p>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <p className="text-xs font-medium text-slate-700">
                      {c.experience_years ? `${c.experience_years} yıl` : 'Yeni mezun / 0 yıl'}
                    </p>
                    {c.location && <p className="text-xs text-slate-400">{c.location}</p>}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1 max-w-[200px]">
                      {(c.skills || []).slice(0, 3).map((s, i) => (
                        <span key={i} className="skill-badge text-[11px] py-0">
                          {s}
                        </span>
                      ))}
                      {(c.skills || []).length > 3 && (
                        <span className="badge bg-slate-100 text-slate-500 text-[11px] py-0">
                          +{c.skills.length - 3}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {c.rating ? (
                      <StarRating value={c.rating} readOnly size="sm" />
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`${c.name} durumu`}
                      value={c.status}
                      onChange={(e) =>
                        onQuickStatusChange(c.id, e.target.value as CandidateStatus)
                      }
                      className={`text-xs font-medium px-2.5 py-1 rounded-full border cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-400 ${
                        STATUS_SELECT_CLS[c.status]
                      }`}
                    >
                      {VALID_STATUSES.map((st) => (
                        <option key={st} value={st} className="bg-white text-slate-800">
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2 text-xs text-slate-400">
                      {!!c.note_count && c.note_count > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded font-medium">
                          <StickyNote className="w-3 h-3" />
                          {c.note_count}
                        </span>
                      )}
                      <span>{formatTurkishDate(c.created_at)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
