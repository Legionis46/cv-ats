'use client';

import { useState } from 'react';
import { Candidate, CandidateStatus } from '@/types';
import { getAvatarGradient, getInitials, VALID_STATUSES } from '@/lib/utils';
import { Clock, MapPin, StickyNote } from 'lucide-react';
import StarRating from './StarRating';

interface KanbanBoardProps {
  candidates: Candidate[];
  onSelectCandidate: (id: number) => void;
  onMoveStatus: (id: number, newStatus: CandidateStatus) => void;
}

const COLUMN_STYLE: Record<
  CandidateStatus,
  { headerBg: string; dot: string; badge: string }
> = {
  Yeni: {
    headerBg: 'bg-blue-50/80 border-blue-200/80',
    dot: 'bg-blue-500',
    badge: 'bg-blue-100 text-blue-700',
  },
  İncelendi: {
    headerBg: 'bg-slate-100/90 border-slate-200',
    dot: 'bg-slate-500',
    badge: 'bg-slate-200 text-slate-700',
  },
  'Görüşme Planlandı': {
    headerBg: 'bg-amber-50/80 border-amber-200/80',
    dot: 'bg-amber-500',
    badge: 'bg-amber-100 text-amber-800',
  },
  'Teklif Yapıldı': {
    headerBg: 'bg-emerald-50/80 border-emerald-200/80',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-100 text-emerald-700',
  },
  Reddedildi: {
    headerBg: 'bg-red-50/80 border-red-200/80',
    dot: 'bg-red-400',
    badge: 'bg-red-100 text-red-700',
  },
};

export default function KanbanBoard({
  candidates,
  onSelectCandidate,
  onMoveStatus,
}: KanbanBoardProps) {
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [overStatus, setOverStatus] = useState<CandidateStatus | null>(null);

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 -mx-1 px-1">
      {VALID_STATUSES.map((status) => {
        const colCandidates = candidates.filter((c) => c.status === status);
        const cfg = COLUMN_STYLE[status];
        const isOver = overStatus === status;

        return (
          <div
            key={status}
            onDragOver={(e) => {
              e.preventDefault();
              if (overStatus !== status) setOverStatus(status);
            }}
            onDragLeave={() => {
              if (overStatus === status) setOverStatus(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOverStatus(null);
              const rawId = e.dataTransfer.getData('text/plain');
              const id = Number(rawId) || draggedId;
              setDraggedId(null);
              if (id) {
                const target = candidates.find((c) => c.id === id);
                if (target && target.status !== status) {
                  onMoveStatus(id, status);
                }
              }
            }}
            className={`w-72 flex-shrink-0 rounded-xl border transition-all flex flex-col max-h-[calc(100vh-260px)] min-h-[380px] ${
              isOver
                ? 'border-blue-400 bg-blue-50/40 ring-2 ring-blue-100'
                : 'border-slate-200 bg-slate-100/60'
            }`}
          >
            {/* Column header */}
            <div
              className={`px-3.5 py-3 rounded-t-xl border-b flex items-center justify-between ${cfg.headerBg}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dot}`} />
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide truncate">
                  {status}
                </h3>
              </div>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.badge}`}>
                {colCandidates.length}
              </span>
            </div>

            {/* Cards */}
            <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
              {colCandidates.length === 0 ? (
                <div className="text-center py-8 px-3 border border-dashed border-slate-200 rounded-lg text-xs text-slate-400">
                  Adayı buraya sürükleyin
                </div>
              ) : (
                colCandidates.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedId(c.id);
                      e.dataTransfer.setData('text/plain', String(c.id));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setOverStatus(null);
                    }}
                    onClick={() => onSelectCandidate(c.id)}
                    className={`bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm cursor-grab active:cursor-grabbing hover:border-blue-300 hover:shadow transition-all ${
                      draggedId === c.id ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-2">
                      <div
                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${getAvatarGradient(
                          c.name
                        )} flex items-center justify-center flex-shrink-0`}
                      >
                        <span className="text-white font-semibold text-xs">
                          {getInitials(c.name)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{c.name}</p>
                        {c.last_position && (
                          <p className="text-xs text-slate-500 truncate">{c.last_position}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500 mb-2 flex-wrap">
                      {!!c.experience_years && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-500" />
                          {c.experience_years} yıl
                        </span>
                      )}
                      {c.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-rose-400" />
                          {c.location}
                        </span>
                      )}
                      {!!c.note_count && c.note_count > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 font-medium">
                          <StickyNote className="w-3 h-3" />
                          {c.note_count}
                        </span>
                      )}
                    </div>

                    {!!c.rating && (
                      <div className="mb-2">
                        <StarRating value={c.rating} readOnly size="sm" />
                      </div>
                    )}

                    {(c.skills || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {c.skills.slice(0, 3).map((s, i) => (
                          <span key={i} className="skill-badge text-[11px] py-0">
                            {s}
                          </span>
                        ))}
                        {c.skills.length > 3 && (
                          <span className="badge bg-slate-100 text-slate-500 text-[11px] py-0">
                            +{c.skills.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
