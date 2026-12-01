import { Confederation, Team } from '../engine/types';
import { computeCompositeStrength } from '../engine/matchSimulator';

const CONF_COLORS: Record<Confederation | 'INTER' | 'FIFA', { primary: string; soft: string; text: string }> = {
  AFC: { primary: '#059669', soft: '#d1fae5', text: '#065f46' },
  CAF: { primary: '#d97706', soft: '#fef3c7', text: '#92400e' },
  CONCACAF: { primary: '#0284c7', soft: '#e0f2fe', text: '#075985' },
  CONMEBOL: { primary: '#2563eb', soft: '#dbeafe', text: '#1e40af' },
  OFC: { primary: '#0d9488', soft: '#ccfbf1', text: '#115e59' },
  UEFA: { primary: '#4f46e5', soft: '#e0e7ff', text: '#3730a3' },
  INTER: { primary: '#64748b', soft: '#f1f5f9', text: '#334155' },
  FIFA: { primary: '#ca8a04', soft: '#fef9c3', text: '#854d0e' },
};

export function getConfColor(conf: Confederation | 'INTER' | 'FIFA') {
  return CONF_COLORS[conf] ?? CONF_COLORS.FIFA;
}

export function ConfederationEmblem({
  confederation,
  size = 28,
  className = '',
}: {
  confederation: Confederation | 'INTER' | 'FIFA';
  size?: number;
  className?: string;
}) {
  const palette = getConfColor(confederation);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="2" y="2" width="32" height="32" rx="8" fill={palette.soft} stroke={palette.primary} strokeWidth="1.5" />
      {confederation === 'AFC' && (
        <path d="M18 8L21 15H28L22.5 19.5L24.5 27L18 22.5L11.5 27L13.5 19.5L8 15H15L18 8Z" fill={palette.primary} />
      )}
      {confederation === 'CAF' && (
        <>
          <circle cx="18" cy="18" r="8" stroke={palette.primary} strokeWidth="2.2" />
          <path d="M14 14L22 22M22 14L14 22" stroke={palette.primary} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {confederation === 'CONCACAF' && (
        <>
          <path d="M10 24L18 9L26 24H10Z" stroke={palette.primary} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="18" cy="19" r="2.5" fill={palette.primary} />
        </>
      )}
      {confederation === 'CONMEBOL' && (
        <>
          <circle cx="18" cy="18" r="7.5" fill={palette.primary} fillOpacity="0.18" stroke={palette.primary} strokeWidth="2" />
          <path d="M13 18H23M18 13V23" stroke={palette.primary} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {confederation === 'OFC' && (
        <>
          <path d="M9 19C12 15 15 15 18 19C21 23 24 23 27 19" stroke={palette.primary} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M9 13C12 10 15 10 18 13C21 16 24 16 27 13" stroke={palette.primary} strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
          <circle cx="18" cy="24" r="2" fill={palette.primary} />
        </>
      )}
      {confederation === 'UEFA' && (
        <>
          <circle cx="18" cy="18" r="8.5" stroke={palette.primary} strokeWidth="1.8" strokeDasharray="3 2.5" />
          <circle cx="18" cy="18" r="3.5" fill={palette.primary} />
        </>
      )}
      {(confederation === 'INTER' || confederation === 'FIFA') && (
        <>
          <path d="M13 11H23L21 20C20.5 22 19.3 23 18 23C16.7 23 15.5 22 15 20L13 11Z" fill={palette.primary} />
          <path d="M14 26H22M18 23V26" stroke={palette.primary} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function SlotDonutGauge({
  segments,
  totalQualified,
  totalCapacity = 48,
}: {
  segments: Array<{ id: Confederation | 'INTER'; label: string; filled: number; capacity: number }>;
  totalQualified: number;
  totalCapacity?: number;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = segments.map((seg) => {
    const segLen = (seg.capacity / totalCapacity) * circumference;
    const filledLen = (seg.filled / totalCapacity) * circumference;
    const startOffset = cumulativeOffset;
    cumulativeOffset += segLen;
    return {
      ...seg,
      segLen,
      filledLen,
      startOffset,
      color: getConfColor(seg.id).primary,
    };
  });

  return (
    <div className="flex flex-col items-center gap-3.5 sm:flex-row sm:items-center">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#1e293b" strokeWidth="12" />
          {arcs.map((arc) => (
            <circle
              key={`bg_${arc.id}`}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeOpacity="0.24"
              strokeWidth="12"
              strokeDasharray={`${Math.max(0, arc.segLen - 2)} ${circumference}`}
              strokeDashoffset={-arc.startOffset}
            />
          ))}
          {arcs.map(
            (arc) =>
              arc.filled > 0 && (
                <circle
                  key={`fill_${arc.id}`}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth="12"
                  strokeDasharray={`${Math.max(0, arc.filledLen - 1.5)} ${circumference}`}
                  strokeDashoffset={-arc.startOffset}
                  strokeLinecap="butt"
                />
              )
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-2xl font-bold text-white tabular-nums">{totalQualified}</span>
          <span className="text-[10px] font-medium text-slate-400">dari {totalCapacity} slot</span>
        </div>
      </div>

      <div className="grid w-full grid-cols-2 gap-x-2.5 gap-y-2 text-[11px]">
        {arcs.map((arc) => (
          <div key={arc.id} className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="h-2 w-2 rounded-xs shrink-0" style={{ backgroundColor: arc.color }} />
              <span className="font-medium text-slate-200 whitespace-nowrap">{arc.label}</span>
            </div>
            <span className="font-mono text-slate-300 tabular-nums shrink-0">
              {arc.filled}/{arc.capacity}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SlotPipMatrix({
  directTotal,
  directFilled,
  playoffTotal,
  playoffFilled,
  color,
}: {
  directTotal: number;
  directFilled: number;
  playoffTotal: number;
  playoffFilled: number;
  color: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1" aria-label={`${directFilled} dari ${directTotal} slot langsung terisi`}>
      {Array.from({ length: directTotal }).map((_, idx) => {
        const active = idx < directFilled;
        return (
          <span
            key={`d_${idx}`}
            className="h-2 w-3 rounded-[2px] transition-colors"
            style={{
              backgroundColor: active ? color : '#e2e8f0',
            }}
          />
        );
      })}
      {playoffTotal > 0 && (
        <span className="mx-0.5 text-[10px] font-bold text-slate-300" aria-hidden="true">
          +
        </span>
      )}
      {Array.from({ length: playoffTotal }).map((_, idx) => {
        const active = idx < playoffFilled;
        return (
          <span
            key={`p_${idx}`}
            className="h-2 w-2 rotate-45 rounded-[1px] border transition-colors"
            style={{
              backgroundColor: active ? '#f59e0b' : '#f8fafc',
              borderColor: active ? '#d97706' : '#cbd5e1',
            }}
          />
        );
      })}
    </div>
  );
}

export function StrengthComparisonBar({
  home,
  away,
  isNeutralVenue,
}: {
  home: Team;
  away: Team;
  isNeutralVenue: boolean;
}) {
  const homeStr = computeCompositeStrength(home, true, isNeutralVenue);
  const awayStr = computeCompositeStrength(away, false, isNeutralVenue);
  const total = Math.max(1, homeStr + awayStr);
  const homePct = Math.round((homeStr / total) * 100);
  const awayPct = 100 - homePct;

  return (
    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
      <span className="font-mono font-semibold text-emerald-700 tabular-nums w-8">{homePct}%</span>
      <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className="bg-emerald-600 transition-all duration-300" style={{ width: `${homePct}%` }} />
        <div className="bg-sky-600 transition-all duration-300" style={{ width: `${awayPct}%` }} />
      </div>
      <span className="font-mono font-semibold text-sky-700 tabular-nums w-8 text-right">{awayPct}%</span>
    </div>
  );
}
