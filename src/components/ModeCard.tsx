import React, { useState } from 'react';
import type { ModeResult, TravelMode, WinnerBadge } from '../types';
import { formatDuration, formatINR } from '../lib/calculator';
import { TimelineBar } from './TimelineBar';

interface ModeCardProps {
  result: ModeResult;
  maxMinutes: number;
  isSelected: boolean;
  onHover: (mode: TravelMode | null) => void;
  onSelect: (mode: TravelMode) => void;
}

const MODE_ICON: Record<TravelMode, string> = {
  flight: 'flight',
  train: 'train',
  bus: 'directions_bus',
  car: 'directions_car',
  walk: 'directions_walk',
};

const MODE_GRADIENT: Record<TravelMode, string> = {
  flight: 'icon-grad-flight',
  train: 'icon-grad-train',
  bus: 'icon-grad-bus',
  car: 'icon-grad-car',
  walk: 'icon-grad-walk',
};

const MODE_BOX_BG: Record<TravelMode, string> = {
  flight: 'linear-gradient(135deg, rgba(248,250,252,0.14), rgba(147,197,253,0.08))',
  train: 'linear-gradient(135deg, rgba(34,211,238,0.18), rgba(2,132,199,0.08))',
  bus: 'linear-gradient(135deg, rgba(167,139,250,0.18), rgba(99,102,241,0.08))',
  car: 'linear-gradient(135deg, rgba(56,189,248,0.18), rgba(59,130,246,0.08))',
  walk: 'linear-gradient(135deg, rgba(52,211,153,0.18), rgba(16,185,129,0.08))',
};

const BADGE_META: Record<WinnerBadge, { label: string; classes: string }> = {
  'best-value': {
    label: 'Best',
    classes: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  },
  fastest: {
    label: 'Fastest',
    classes: 'bg-white/10 text-white border-white/20',
  },
  cheapest: {
    label: 'Cheapest',
    classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
};

export const ModeCard: React.FC<ModeCardProps> = ({
  result,
  maxMinutes,
  isSelected,
  onHover,
  onSelect,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      onMouseEnter={() => onHover(result.mode)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onSelect(result.mode)}
      className={`rounded-2xl border transition-all duration-200 ${
        isSelected
          ? 'bg-white/[0.06] border-sky-400/55 shadow-[0_10px_30px_rgba(0,0,0,0.35)]'
          : 'bg-white/[0.028] border-white/10 hover:border-white/22 hover:bg-white/[0.045]'
      }`}
    >
      <div className="p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex items-center justify-center w-8 h-8 rounded-lg border shrink-0"
              style={{
                background: MODE_BOX_BG[result.mode],
                borderColor: `${result.color}32`,
              }}
            >
              <span
                className={`material-symbols-rounded text-[15px] tr-icon-grad ${MODE_GRADIENT[result.mode]}`}
              >
                {MODE_ICON[result.mode]}
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-display text-[17px] font-semibold text-white leading-tight">
                  {result.title}
                </h3>
                {result.badges.map((badge) => (
                  <span
                    key={badge}
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${BADGE_META[badge].classes}`}
                  >
                    {BADGE_META[badge].label}
                  </span>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {result.subtitle}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-display text-[22px] font-bold text-white tabular-nums leading-none">
              {formatINR(result.totalCost)}
            </div>
            <div className="flex items-center justify-end gap-1 text-xs text-slate-300 mt-1.5 tabular-nums">
              <span className="material-symbols-rounded text-[11px] text-slate-500">
                schedule
              </span>
              <span className="font-medium">{formatDuration(result.totalMinutes)}</span>
            </div>
          </div>
        </div>

        <TimelineBar
          segments={result.segments}
          totalMinutes={result.totalMinutes}
          maxMinutes={maxMinutes}
        />

        <div className="flex items-center justify-between pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-400 hover:text-white transition-colors"
          >
            <span>{expanded ? 'Hide breakdown' : 'Cost breakdown'}</span>
            <span
              className={`material-symbols-rounded text-[12px] text-slate-500 transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            >
              keyboard_arrow_down
            </span>
          </button>

          {result.note && (
            <span className="text-[11px] font-medium text-emerald-300/90">
              {result.note}
            </span>
          )}
        </div>

        {expanded && (
          <div className="pt-3 border-t border-white/8 space-y-2">
            {result.costs.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 text-xs tabular-nums"
              >
                <div className="min-w-0 truncate">
                  <span className="text-slate-200">{item.label}</span>
                  <span className="text-slate-500 ml-1.5">{item.detail}</span>
                </div>
                <span className="font-semibold text-white shrink-0">
                  {formatINR(item.amount)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between pt-2 border-t border-white/8 text-xs font-semibold tabular-nums">
              <span className="text-slate-400">Door-to-door total</span>
              <span className="text-sky-300">{formatINR(result.totalCost)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
