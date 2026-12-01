import { getMatchScheduleContext } from '../engine/qualificationRules';
import type { Match, TournamentState } from '../engine/types';

interface MatchContextBadgeProps {
  match: Match;
  state: TournamentState;
}

export function MatchContextBadge({ match, state }: MatchContextBadgeProps) {
  const ctx = getMatchScheduleContext(match, state);
  if (!ctx) return null;

  const home = state.teams[match.homeTeamId];
  const away = state.teams[match.awayTeamId];
  if (!home || !away) return null;

  if (ctx.kind === 'GROUP') {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
          {ctx.groupName}
        </span>
        <span className="font-mono tabular-nums">
          {home.flag} {home.id}{' '}
          <strong className="text-slate-900">
            #{ctx.homePos ?? '-'}
          </strong>{' '}
          ({ctx.homePoints ?? 0} pt)
        </span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span className="font-mono tabular-nums">
          {away.flag} {away.id}{' '}
          <strong className="text-slate-900">
            #{ctx.awayPos ?? '-'}
          </strong>{' '}
          ({ctx.awayPoints ?? 0} pt)
        </span>
      </div>
    );
  }

  const winner = ctx.advancingTeamId ? state.teams[ctx.advancingTeamId] : null;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
      <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-800">
        {ctx.legLabel}
      </span>
      {ctx.aggregateLabel && (
        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700 tabular-nums">
          {ctx.aggregateLabel}
        </span>
      )}
      <span
        className={`rounded border px-1.5 py-0.5 font-semibold ${
          ctx.advancingTeamId
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : 'border-amber-200/80 bg-amber-50/70 text-amber-800'
        }`}
      >
        {winner ? `${winner.flag} ` : ''}
        {ctx.advancingNote}
      </span>
    </div>
  );
}
