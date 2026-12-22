'use client';

import { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  value: number | null;
  onChange?: (rating: number | null) => void;
  size?: 'sm' | 'md';
  readOnly?: boolean;
  dark?: boolean;
}

export default function StarRating({
  value,
  onChange,
  size = 'sm',
  readOnly = false,
  dark = false,
}: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const current = value ?? 0;
  const activeCount = hovered ?? current;
  const iconCls = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  if (readOnly) {
    if (!current) return null;
    return (
      <div
        className="inline-flex items-center gap-0.5"
        aria-label={`${current} / 5 yıldız`}
        title={`${current} / 5 puan`}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`${iconCls} ${
              star <= current
                ? 'fill-amber-400 text-amber-400'
                : dark
                  ? 'text-slate-600'
                  : 'text-slate-200'
            }`}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-0.5"
      onMouseLeave={() => setHovered(null)}
      role="group"
      aria-label="Aday puanı"
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onMouseEnter={() => setHovered(star)}
          onClick={(e) => {
            e.stopPropagation();
            onChange?.(current === star ? null : star);
          }}
          aria-label={`${star} yıldız ver`}
          title={current === star ? 'Puanı kaldır' : `${star} / 5 puan`}
          className="p-0.5 rounded transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <Star
            className={`${iconCls} transition-colors ${
              star <= activeCount
                ? 'fill-amber-400 text-amber-400'
                : dark
                  ? 'text-slate-500 hover:text-amber-300'
                  : 'text-slate-300 hover:text-amber-300'
            }`}
          />
        </button>
      ))}
    </div>
  );
}
