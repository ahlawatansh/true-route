import React from 'react';
import type { TimeSegment } from '../types';
import { formatDuration } from '../lib/calculator';

interface TimelineBarProps {
  segments: TimeSegment[];
  totalMinutes: number;
  maxMinutes: number;
}

const KIND_COLOR: Record<TimeSegment['kind'], string> = {
  cab: 'bg-violet-400',
  wait: 'bg-amber-400',
  travel: 'bg-sky-400',
};

const KIND_TEXT: Record<TimeSegment['kind'], string> = {
  cab: 'text-violet-300',
  wait: 'text-amber-300',
  travel: 'text-sky-300',
};

export const TimelineBar: React.FC<TimelineBarProps> = ({
  segments,
  totalMinutes,
  maxMinutes,
}) => {
  const safeMax = Math.max(totalMinutes, maxMinutes, 1);
  const totalPct = Math.min(100, Math.max(12, (totalMinutes / safeMax) * 100));

  return (
    <div className="space-y-2">
      {/* S [proportional bar] D — D sits at the actual end of this trip relative to the longest mode */}
      <div className="flex items-center gap-2">
        <span
          title="Source"
          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-white/[0.08] text-[9px] font-semibold text-slate-300 shrink-0"
        >
          S
        </span>

        {/* Full comparison track */}
        <div className="relative flex-1 h-4 flex items-center">
          {/* Subtle baseline track for full max duration */}
          <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/[0.05]" />

          {/* Active trip bar + D endpoint positioned at actual finish time */}
          <div
            className="relative flex items-center h-full transition-all duration-300"
            style={{ width: `${totalPct}%` }}
          >
            <div className="flex items-center flex-1 h-1.5 rounded-full overflow-hidden gap-[1.5px]">
              {segments.map((seg) => {
                const segPct = (seg.minutes / Math.max(totalMinutes, 1)) * 100;
                return (
                  <div
                    key={`${seg.key}-${seg.label}`}
                    title={`${seg.label}: ${formatDuration(seg.minutes)}`}
                    style={{ width: `${Math.max(segPct, 2.5)}%` }}
                    className={`h-full rounded-full ${KIND_COLOR[seg.kind]} opacity-95`}
                  />
                );
              })}
            </div>
            <span
              title={`Destination · ${formatDuration(totalMinutes)}`}
              className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-500/15 border border-blue-400/35 text-[9px] font-semibold text-blue-300 shrink-0"
            >
              D
            </span>
          </div>
        </div>
      </div>

      {/* Crisp single-flow segment chips */}
      <div className="flex flex-wrap items-center gap-1.5 tabular-nums pl-6">
        {segments.map((seg) => (
          <span
            key={`${seg.key}-${seg.label}-chip`}
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.03] border border-white/[0.05] px-2 py-0.5 text-[11px] text-slate-400"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${KIND_COLOR[seg.kind]}`} />
            <span>{seg.label}</span>
            <span className={`font-semibold ${KIND_TEXT[seg.kind]}`}>
              {formatDuration(seg.minutes)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
};
