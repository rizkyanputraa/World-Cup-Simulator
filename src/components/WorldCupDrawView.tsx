import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FastForward, Play, RefreshCw, Sparkles, Square } from 'lucide-react';
import { formatIndonesianDate } from '../engine/calendar';
import { WORLD_CUP_GROUP_LETTERS } from '../engine/drawEngine';
import { Confederation, PendingQualificationDraw, TournamentState } from '../engine/types';

interface WorldCupDrawViewProps {
  state: TournamentState;
  busy: boolean;
  onStartRound1Draw: (confederation: Confederation) => Promise<void>;
  onQualDrawStep: (drawId: string) => Promise<void>;
  onQualDrawComplete: (drawId: string) => Promise<void>;
  onQualDrawCompleteAll: () => Promise<void>;
  onDrawStep: () => Promise<void>;
  onDrawComplete: () => Promise<void>;
  onFastForwardToDraw: () => Promise<void>;
  onGoToWorldCup: () => void;
}

const ROUND1_DRAW_INFO: Array<{
  conf: Confederation;
  label: string;
  kindLabel: string;
  desc: string;
}> = [
  {
    conf: 'AFC',
    label: 'AFC Putaran 1',
    kindLabel: 'Undian Gugur (10 Pasang)',
    desc: '20 negara peringkat terbawah diundi menjadi 10 laga kandang-tandang.',
  },
  {
    conf: 'CAF',
    label: 'CAF Putaran 1',
    kindLabel: 'Undian Grup (9 Grup x 6 Tim)',
    desc: '54 negara Afrika diundi dari 6 pot unggulan FIFA.',
  },
  {
    conf: 'CONCACAF',
    label: 'CONCACAF Putaran 1',
    kindLabel: 'Undian Gugur (5 Pasang)',
    desc: '10 negara peringkat terbawah diundi ke 5 pasang laga kandang-tandang.',
  },
  {
    conf: 'OFC',
    label: 'OFC Putaran 1',
    kindLabel: 'Undian Gugur (2 Semifinal)',
    desc: '4 negara peringkat terbawah Oseania memperebutkan 1 tiket Putaran 2.',
  },
  {
    conf: 'UEFA',
    label: 'UEFA Putaran 1',
    kindLabel: 'Undian Grup (12 Grup)',
    desc: '54 negara Eropa diundi dari 5 pot unggulan ke dalam 12 grup.',
  },
];

export function WorldCupDrawView({
  state,
  busy,
  onStartRound1Draw,
  onQualDrawStep,
  onQualDrawComplete,
  onQualDrawCompleteAll,
  onDrawStep,
  onDrawComplete,
  onFastForwardToDraw,
  onGoToWorldCup,
}: WorldCupDrawViewProps) {
  const [stirringPot, setStirringPot] = useState<number | null>(null);
  const [autoDrawing, setAutoDrawing] = useState(false);
  const [selectedQualDrawId, setSelectedQualDrawId] = useState<string>('');
  const autoTimerRef = useRef<number | null>(null);

  const pendingQualDraws = state.pendingQualDraws ?? [];
  const activeQualDraw: PendingQualificationDraw | null =
    pendingQualDraws.find((d) => d.id === selectedQualDrawId) ?? pendingQualDraws[0] ?? null;

  const wcDraw = state.worldCupDraw;
  const isWcDrawPhase =
    state.phase === 'WC_DRAW_READY' ||
    state.phase === 'WC_DRAW_IN_PROGRESS' ||
    state.phase === 'WC_GROUP_STAGE' ||
    state.phase === 'WC_KNOCKOUT' ||
    state.phase === 'COMPLETED';
  const isWcDrawFinished =
    state.phase === 'WC_GROUP_STAGE' || state.phase === 'WC_KNOCKOUT' || state.phase === 'COMPLETED';

  const activeMode = activeQualDraw ? 'QUAL' : isWcDrawPhase && wcDraw ? 'WC' : 'WAIT';

  const activePotNumber =
    activeMode === 'QUAL' && activeQualDraw
      ? activeQualDraw.pendingPlan[activeQualDraw.currentStepIndex]?.potNumber ?? null
      : activeMode === 'WC' && wcDraw
        ? wcDraw.pendingPlan[wcDraw.currentStepIndex]?.potNumber ?? null
        : null;

  const remainingQualSteps = activeQualDraw
    ? activeQualDraw.pendingPlan.length - activeQualDraw.currentStepIndex
    : 0;
  const remainingWcSteps = wcDraw ? wcDraw.pendingPlan.length - wcDraw.currentStepIndex : 0;

  useEffect(() => {
    if (!autoDrawing) {
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
      return;
    }

    if (activeMode === 'QUAL' && activeQualDraw && remainingQualSteps > 0) {
      let cancelled = false;
      autoTimerRef.current = window.setTimeout(async () => {
        if (!busy && !cancelled) {
          setStirringPot(activePotNumber);
          await new Promise((r) => setTimeout(r, 220));
          if (!cancelled) await onQualDrawStep(activeQualDraw.id);
          if (!cancelled) setStirringPot(null);
        }
      }, 240);
      return () => {
        cancelled = true;
        if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      };
    }

    if (activeMode === 'WC' && wcDraw && remainingWcSteps > 0) {
      let cancelled = false;
      autoTimerRef.current = window.setTimeout(async () => {
        if (!busy && !cancelled) {
          setStirringPot(activePotNumber);
          await new Promise((r) => setTimeout(r, 240));
          if (!cancelled) await onDrawStep();
          if (!cancelled) setStirringPot(null);
        }
      }, 260);
      return () => {
        cancelled = true;
        if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
      };
    }

    setAutoDrawing(false);
  }, [
    autoDrawing,
    activeMode,
    activeQualDraw?.id,
    activeQualDraw?.currentStepIndex,
    remainingQualSteps,
    wcDraw?.currentStepIndex,
    remainingWcSteps,
    busy,
    activePotNumber,
    onQualDrawStep,
    onDrawStep,
  ]);

  const handleManualStep = async () => {
    if (busy || !activePotNumber) return;
    setStirringPot(activePotNumber);
    await new Promise((r) => setTimeout(r, 450));
    if (activeMode === 'QUAL' && activeQualDraw) {
      await onQualDrawStep(activeQualDraw.id);
    } else if (activeMode === 'WC') {
      await onDrawStep();
    }
    setStirringPot(null);
  };

  const unplayedRound1Confs = ROUND1_DRAW_INFO.filter((item) => {
    const cs = state.confederations[item.conf];
    if (!cs || cs.currentRound !== 1 || cs.completed) return false;
    if (pendingQualDraws.some((d) => d.confederation === item.conf && d.roundNumber === 1)) return false;
    const r1Matches = state.matches.filter((m) => m.confederation === item.conf && m.roundNumber === 1);
    return r1Matches.length > 0 && !r1Matches.some((m) => m.played);
  });

  // Render Qualification Draw Studio when any Qualification Group or Knockout draw is queued
  if (activeMode === 'QUAL' && activeQualDraw) {
    const lastTeam = activeQualDraw.lastDrawn ? state.teams[activeQualDraw.lastDrawn.teamId] : null;
    const totalBalls = activeQualDraw.pendingPlan.length;

    return (
      <div className="space-y-8">
        {pendingQualDraws.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <span className="text-xs font-semibold text-slate-600">Antrean Undian Kualifikasi:</span>
            {pendingQualDraws.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setAutoDrawing(false);
                  setSelectedQualDrawId(d.id);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  d.id === activeQualDraw.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {d.title} ({d.currentStepIndex}/{d.pendingPlan.length})
              </button>
            ))}
          </div>
        )}

        <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-6 text-white md:p-8">
          <img
            src="/src/assets/images/draw_studio_stage_1796098488022.jpg"
            alt="Panggung Studio Pengundian Bola"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-950/90 to-slate-950" />
          <div className="relative z-10 flex flex-col justify-between gap-6 border-b border-slate-800 pb-6 lg:flex-row lg:items-center">
            <div>
              <p className="text-xs font-medium text-emerald-400">
                Pengundian Kualifikasi FIFA 2026 ·{' '}
                {activeQualDraw.drawKind === 'GROUP' ? 'Format Fase Grup' : 'Format Sistem Gugur'} · Jadwal Mulai{' '}
                {formatIndonesianDate(activeQualDraw.startDay, true)}
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white md:text-3xl">
                {activeQualDraw.title}
              </h2>
              <p className="mt-1 text-xs text-slate-400">{activeQualDraw.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleManualStep}
                disabled={busy || autoDrawing || remainingQualSteps === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  Tarik Bola Berikutnya ({activeQualDraw.currentStepIndex}/{totalBalls})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAutoDrawing((v) => !v)}
                disabled={remainingQualSteps === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                {autoDrawing ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Jeda Animasi</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Undi Otomatis</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAutoDrawing(false);
                  onQualDrawComplete(activeQualDraw.id);
                }}
                disabled={busy || remainingQualSteps === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50 whitespace-nowrap"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>Selesaikan Cepat</span>
              </button>

              {pendingQualDraws.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setAutoDrawing(false);
                    onQualDrawCompleteAll();
                  }}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-950/60 px-3.5 py-2.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-900 disabled:opacity-50 whitespace-nowrap"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  <span>Undi Semua Antrean ({pendingQualDraws.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative z-10 mt-5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>Progres Pengundian Bola</span>
              <span className="font-mono tabular-nums text-emerald-400">
                {activeQualDraw.currentStepIndex} / {totalBalls} Bola ({Math.round((activeQualDraw.currentStepIndex / Math.max(1, totalBalls)) * 100)}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.round((activeQualDraw.currentStepIndex / Math.max(1, totalBalls)) * 100)}%` }}
              />
            </div>
          </div>

          {/* Glass Draw Bowls */}
          <div
            className={`relative z-10 mt-6 grid grid-cols-1 gap-6 ${
              activeQualDraw.pots.length <= 2
                ? 'md:grid-cols-2'
                : activeQualDraw.pots.length <= 4
                  ? 'sm:grid-cols-2 xl:grid-cols-4'
                  : 'sm:grid-cols-2 lg:grid-cols-3'
            }`}
            data-testid="qual-draw-pots-grid"
          >
            {activeQualDraw.pots.map((pot) => {
              const isPotActive = activePotNumber === pot.potNumber;
              const isStirring = stirringPot === pot.potNumber;
              const undrawnIds = pot.teamIds.filter((id) => !activeQualDraw.drawnTeamIds.includes(id));

              return (
                <div
                  key={pot.potNumber}
                  className={`flex flex-col items-center rounded-xl border p-4 transition-colors ${
                    isPotActive ? 'border-emerald-500/70 bg-slate-900/90' : 'border-slate-800 bg-slate-900/50'
                  }`}
                >
                  <div className="flex w-full items-center justify-between text-xs">
                    <span className="font-display font-bold text-white">
                      Pot {pot.potNumber}
                      {pot.potNumber === 1 && (
                        <span className="ml-1.5 text-[11px] font-normal text-amber-400">· Unggulan</span>
                      )}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {undrawnIds.length}/{pot.teamIds.length} Bola
                    </span>
                  </div>

                  <div
                    className="relative mt-4 flex h-40 w-full items-center justify-center overflow-hidden rounded-t-lg rounded-b-[56px] border border-slate-600/60 bg-gradient-to-b from-slate-800/40 via-slate-800/20 to-slate-700/40 p-3 shadow-inner"
                    data-testid={`qual-pot-bowl-${pot.potNumber}`}
                  >
                    <div className="pointer-events-none absolute inset-x-4 top-2 h-2 rounded-full bg-white/10" />
                    {undrawnIds.length === 0 ? (
                      <span className="text-xs font-medium text-slate-500">Pot Kosong · Selesai</span>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {undrawnIds.map((tid, idx) => {
                          const team = state.teams[tid];
                          if (!team) return null;
                          return (
                            <div
                              key={tid}
                              title={`${team.name} (#${team.rank})`}
                              style={{ animationDelay: `${(idx % 6) * 0.3}s` }}
                              className={`flex h-10 w-10 flex-col items-center justify-center rounded-full border shadow-md select-none ${
                                pot.potNumber === 1
                                  ? 'border-amber-300/70 bg-[radial-gradient(circle_at_30%_30%,#fef3c7,#f59e0b_70%,#92400e)] text-slate-950'
                                  : 'border-white/70 bg-[radial-gradient(circle_at_30%_30%,#ffffff,#e2e8f0_65%,#64748b)] text-slate-900'
                              } ${isStirring ? 'animate-ball-stir' : 'animate-ball-idle'}`}
                            >
                              <span className="text-xs leading-none">{team.flag}</span>
                              <span className="mt-0.5 font-mono text-[8px] font-bold leading-none tracking-tight">
                                {team.id}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Spotlight */}
          <div className="relative z-10 mt-6 min-h-[84px] rounded-xl border border-slate-800 bg-slate-900/80 px-6 py-4 backdrop-blur-xs">
            <AnimatePresence mode="wait">
              {activeQualDraw.lastDrawn && lastTeam ? (
                <motion.div
                  key={`${activeQualDraw.lastDrawn.teamId}_${activeQualDraw.currentStepIndex}`}
                  initial={{ opacity: 0.85, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0.4, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-400 bg-[radial-gradient(circle_at_30%_30%,#ffffff,#cbd5e1_70%,#475569)] text-2xl shadow-lg">
                      {lastTeam.flag}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-emerald-400">
                        Bola Terbuka · Dari Pot {activeQualDraw.lastDrawn.potNumber}
                      </p>
                      <p className="font-display text-xl font-bold text-white">
                        {lastTeam.name} ({lastTeam.id})
                      </p>
                      <p className="text-xs text-slate-400">
                        {lastTeam.confederation} · Peringkat FIFA #{lastTeam.rank} · Skuad €{lastTeam.marketValueEurM}M
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-400">Masuk ke Bagan Resmi</p>
                    <p className="font-display text-2xl font-bold text-amber-400">
                      {activeQualDraw.lastDrawn.targetName} · Slot {activeQualDraw.lastDrawn.slotIndex + 1}
                    </p>
                  </div>
                </motion.div>
              ) : (
                <div className="flex h-full items-center justify-between text-xs text-slate-400">
                  <span>
                    Tekan &ldquo;Tarik Bola Berikutnya&rdquo; atau &ldquo;Undi Otomatis&rdquo; untuk memulai pengundian kualifikasi.
                  </span>
                  <span className="font-mono tabular-nums">
                    0 / {totalBalls} Bola Terundi
                  </span>
                </div>
              )}
            </AnimatePresence>
          </div>
        </section>

        {/* Live Qualification Group Board or Knockout Bracket Board (only shown once drawing begins!) */}
        {activeQualDraw.currentStepIndex === 0 ? (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
            <h3 className="font-display text-base font-bold text-slate-900">
              Grup &amp; Jadwal {activeQualDraw.title} Belum Ditampilkan
            </h3>
            <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
              Tarik bola pertama atau jalankan &ldquo;Undi Otomatis&rdquo; di atas untuk mulai membentuk grup, pasangan gugur, dan jadwal resmi di kalender.
            </p>
          </section>
        ) : (
          <>
            {activeQualDraw.drawKind === 'GROUP' && activeQualDraw.previewGroups && (
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Hasil Sementara {activeQualDraw.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Jadwal pertandingan kandang-tandang otomatis tersusun di kalender setelah seluruh bola ditarik.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                    {activeQualDraw.drawnTeamIds.length} / {totalBalls} Tim
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {activeQualDraw.previewGroups.map((group) => (
                    <div key={group.id} className="rounded-lg border border-slate-200 bg-slate-50/40 p-4">
                      <h4 className="border-b border-slate-200 pb-2 font-display text-sm font-bold text-slate-900">
                        {group.name}
                      </h4>
                      <div className="mt-2.5 space-y-1.5">
                        {activeQualDraw.pots.map((pot, slotIdx) => {
                          const tid = group.teamIds[slotIdx];
                          const team = tid ? state.teams[tid] : null;
                          return (
                            <div
                              key={pot.potNumber}
                              className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-xs ${
                                team
                                  ? 'border-slate-200 bg-white text-slate-900'
                                  : 'border-dashed border-slate-200 bg-slate-50 text-slate-400'
                              }`}
                            >
                              {team ? (
                                <>
                                  <span className="truncate font-semibold">
                                    {team.flag} {team.name}
                                  </span>
                                  <span className="ml-2 font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                                    #{team.rank}
                                  </span>
                                </>
                              ) : (
                                <span>Menunggu Pot {pot.potNumber}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeQualDraw.drawKind === 'KNOCKOUT' && activeQualDraw.previewTies && (
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Bagan Pasangan Gugur · {activeQualDraw.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pemenang ditentukan melalui pertandingan sistem gugur resmi FIFA.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                    {activeQualDraw.drawnTeamIds.length} / {totalBalls} Tim
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {activeQualDraw.previewTies.map((tie) => {
                    const t1 = tie.team1Id ? state.teams[tie.team1Id] : null;
                    const t2 = tie.team2Id ? state.teams[tie.team2Id] : null;
                    return (
                      <div key={tie.tieId} className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                        <p className="text-xs font-semibold text-slate-500">{tie.tieName}</p>
                        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                          <div
                            className={`flex-1 rounded border px-3 py-2 ${
                              t1 ? 'border-slate-200 bg-white font-semibold text-slate-900' : 'border-dashed border-slate-200 text-slate-400'
                            }`}
                          >
                            {t1 ? `${t1.flag} ${t1.name} (#${t1.rank})` : 'Menunggu Bola Unggulan'}
                          </div>
                          <span className="font-mono font-bold text-slate-400">vs</span>
                          <div
                            className={`flex-1 rounded border px-3 py-2 ${
                              t2 ? 'border-slate-200 bg-white font-semibold text-slate-900' : 'border-dashed border-slate-200 text-slate-400'
                            }`}
                          >
                            {t2 ? `${t2.flag} ${t2.name} (#${t2.rank})` : 'Menunggu Bola Penantang'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    );
  }

  // Waiting for 48 teams -> show Qualification Round 1 Visual Draw launcher + World Cup countdown
  if (activeMode === 'WAIT' || !wcDraw) {
    const qualifiedCount = Object.values(state.teams).filter((t) => t.qualifiedForWorldCup).length;
    return (
      <div className="space-y-6">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-white">
          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            <div className="relative min-h-[240px] bg-slate-900 lg:col-span-4">
              <img
                src="/src/assets/images/trophy_crest_showcase_1796098490202.jpg"
                alt="Trofi Emas Piala Dunia FIFA 2026"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-slate-950/80" />
            </div>
            <div className="flex flex-col justify-center p-8 lg:col-span-8">
              <p className="text-xs font-medium text-emerald-400">
                Pengundian Piala Dunia FIFA 2026 · 4 Pot Unggulan Resmi (Tanpa Tuan Rumah Otomatis)
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold [text-wrap:balance]">
                Menunggu Lengkapnya 48 Negara Lolos Kualifikasi
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-300">
                Saat ini <span className="font-mono font-bold text-white tabular-nums">{qualifiedCount} dari 48</span> negara telah lolos melalui jalur kualifikasi konfederasi. Semua negara termasuk Amerika Serikat, Kanada, dan Meksiko harus bertanding melewati kualifikasi.
              </p>
              <div className="mt-5 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((qualifiedCount / 48) * 100))}%` }}
                />
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={onFastForwardToDraw}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
                >
                  <FastForward className="h-4 w-4" />
                  <span>Simulasikan Kualifikasi ke Pengundian 48 Tim</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Qualification Visual Draw Launcher for Round 1 Groups & Knockouts */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="border-b border-slate-200 pb-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Pengundian Visual Fase Kualifikasi (Grup & Sistem Gugur)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Setiap putaran lanjutan kualifikasi (AFC R2–R5, CAF R2, CONCACAF R2–R3, OFC R2–R3, UEFA R2, dan Play-off Antarkonfederasi) otomatis membuka ruang undian bola saat putaran sebelumnya rampung. Untuk Putaran 1 yang belum dimulai, Anda juga dapat memutar ulang undian visual di bawah ini:
            </p>
          </div>

          {unplayedRound1Confs.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              Semua Putaran 1 konfederasi sudah mulai berjalan atau telah melewati undian awal. Undian visual berikutnya akan muncul otomatis di tab ini begitu putaran berjalan selesai.
            </p>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {unplayedRound1Confs.map((item) => (
                <div key={item.conf} className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                      {item.kindLabel}
                    </p>
                    <h4 className="mt-1 font-display text-base font-bold text-slate-900">{item.label}</h4>
                    <p className="mt-1 text-xs text-slate-600">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartRound1Draw(item.conf)}
                    disabled={busy}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600/30 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Putar Undian Visual {item.conf}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // World Cup 2026 Group Draw (48 teams, 4 Pots of 12 based purely on FIFA Ranking)
  const lastTeam = wcDraw.lastDrawn ? state.teams[wcDraw.lastDrawn.teamId] : null;
  const remainingCount = wcDraw.pendingPlan.length - wcDraw.currentStepIndex;

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-6 text-white md:p-8">
        <img
          src="/src/assets/images/draw_studio_stage_1796098488022.jpg"
          alt="Panggung Studio Pengundian Piala Dunia 2026"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-950/90 to-slate-950" />
        <div className="relative z-10 flex flex-col justify-between gap-6 border-b border-slate-800 pb-6 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-medium text-emerald-400">
              Panggung Pengundian Resmi FIFA 2026 · 4 Pot Unggulan · Aturan Pemisahan Konfederasi
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white md:text-3xl">
              Simulasi Pengundian Grup Piala Dunia
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              48 negara pemenang kualifikasi disusun otomatis ke dalam Pot 1–4 berdasarkan peringkat FIFA terbaru. Maksimal 1 tim per konfederasi di tiap grup (kecuali UEFA maksimal 2 tim).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!isWcDrawFinished ? (
              <>
                <button
                  type="button"
                  onClick={handleManualStep}
                  disabled={busy || autoDrawing || remainingCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Tarik Bola Berikutnya ({wcDraw.currentStepIndex}/48)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoDrawing((v) => !v)}
                  disabled={remainingCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {autoDrawing ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Jeda Animasi</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Undi Otomatis</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAutoDrawing(false);
                    onDrawComplete();
                  }}
                  disabled={busy || remainingCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  <span>Selesaikan Cepat</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onGoToWorldCup}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
              >
                <span>Buka Jadwal & Klasemen Piala Dunia</span>
              </button>
            )}
          </div>
        </div>

        <div className="relative z-10 mt-5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Progres Pengundian 48 Negara</span>
            <span className="font-mono tabular-nums text-emerald-400">
              {wcDraw.currentStepIndex} / 48 Bola ({Math.round((wcDraw.currentStepIndex / 48) * 100)}%)
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.round((wcDraw.currentStepIndex / 48) * 100)}%` }}
            />
          </div>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4" data-testid="draw-pots-grid">
          {wcDraw.pots.map((pot) => {
            const isPotActive = activePotNumber === pot.potNumber;
            const isStirring = stirringPot === pot.potNumber;
            const undrawnIds = pot.teamIds.filter((id) => !wcDraw.drawnTeamIds.includes(id));

            return (
              <div
                key={pot.potNumber}
                className={`flex flex-col items-center rounded-xl border p-4 transition-colors ${
                  isPotActive ? 'border-emerald-500/70 bg-slate-900/90' : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <div className="flex w-full items-center justify-between text-xs">
                  <span className="font-display font-bold text-white">
                    Pot {pot.potNumber}
                    {pot.potNumber === 1 && (
                      <span className="ml-1.5 text-[11px] font-normal text-amber-400">· Unggulan Utama</span>
                    )}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {undrawnIds.length}/{pot.teamIds.length} Bola
                  </span>
                </div>

                <div
                  className="relative mt-4 flex h-44 w-full items-center justify-center overflow-hidden rounded-t-lg rounded-b-[64px] border border-slate-600/60 bg-gradient-to-b from-slate-800/40 via-slate-800/20 to-slate-700/40 p-3 shadow-inner"
                  data-testid={`pot-bowl-${pot.potNumber}`}
                >
                  <div className="pointer-events-none absolute inset-x-4 top-2 h-2 rounded-full bg-white/10" />

                  {undrawnIds.length === 0 ? (
                    <span className="text-xs font-medium text-slate-500">Pot Kosong · Selesai</span>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {undrawnIds.map((tid, idx) => {
                        const team = state.teams[tid];
                        if (!team) return null;
                        return (
                          <div
                            key={tid}
                            title={`${team.name} (#${team.rank})`}
                            style={{ animationDelay: `${(idx % 6) * 0.35}s` }}
                            className={`flex h-10 w-10 flex-col items-center justify-center rounded-full border shadow-md select-none ${
                              pot.potNumber === 1
                                ? 'border-amber-300/70 bg-[radial-gradient(circle_at_30%_30%,#fef3c7,#f59e0b_70%,#92400e)] text-slate-950'
                                : 'border-white/70 bg-[radial-gradient(circle_at_30%_30%,#ffffff,#e2e8f0_65%,#64748b)] text-slate-900'
                            } ${isStirring ? 'animate-ball-stir' : 'animate-ball-idle'}`}
                          >
                            <span className="text-xs leading-none">{team.flag}</span>
                            <span className="mt-0.5 font-mono text-[8px] font-bold leading-none tracking-tight">
                              {team.id}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative z-10 mt-6 min-h-[84px] rounded-xl border border-slate-800 bg-slate-900/80 px-6 py-4 backdrop-blur-xs">
          <AnimatePresence mode="wait">
            {wcDraw.lastDrawn && lastTeam ? (
              <motion.div
                key={`${wcDraw.lastDrawn.teamId}_${wcDraw.currentStepIndex}`}
                initial={{ opacity: 0.85, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0.4, y: -4 }}
                transition={{ duration: 0.14 }}
                className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-400 bg-[radial-gradient(circle_at_30%_30%,#ffffff,#cbd5e1_70%,#475569)] text-2xl shadow-lg">
                    {lastTeam.flag}
                  </div>
                  <div>
                    <p className="text-xs font-medium text-emerald-400">
                      Bola Terbuka · Dari Pot {wcDraw.lastDrawn.potNumber}
                    </p>
                    <p className="font-display text-xl font-bold text-white">
                      {lastTeam.name} ({lastTeam.id})
                    </p>
                    <p className="text-xs text-slate-400">
                      {lastTeam.confederation} · Peringkat FIFA #{lastTeam.rank} · Skuad €{lastTeam.marketValueEurM}M
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs text-slate-400">Masuk ke Slot Resmi</p>
                  <p className="font-display text-2xl font-bold text-amber-400">
                    {wcDraw.lastDrawn.groupName} · Posisi {wcDraw.lastDrawn.slotIndex + 1}
                  </p>
                </div>
              </motion.div>
            ) : (
              <div className="flex h-full items-center justify-between text-xs text-slate-400">
                <span>Tekan &ldquo;Tarik Bola Berikutnya&rdquo; atau &ldquo;Undi Otomatis&rdquo; untuk memulai pengundian 48 tim secara visual.</span>
                <span className="font-mono tabular-nums">0 / 48 Bola Terundi</span>
              </div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {wcDraw.currentStepIndex === 0 ? (
        <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <h3 className="font-display text-base font-bold text-slate-900">
            12 Grup &amp; Jadwal Putaran Final Piala Dunia 2026 Belum Ditampilkan
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            Tarik bola pertama atau tekan &ldquo;Undi Otomatis&rdquo; di atas untuk mulai menyusun Grup A hingga Grup L dan menjadwalkan 72 laga fase grup.
          </p>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Hasil Pengundian 12 Grup Piala Dunia 2026 (Grup A – L)
              </h3>
              <p className="text-xs text-slate-500">
                Terisi otomatis secara adil sesuai pot unggulan dan aturan pemisahan konfederasi FIFA.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
              {wcDraw.drawnTeamIds.length} / 48 Tim Ditempatkan
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {WORLD_CUP_GROUP_LETTERS.map((letter) => {
              const group = state.worldCupGroups.find((g) => g.id === `WC_G_${letter}`);
              const slots = [0, 1, 2, 3];
              return (
                <div key={letter} className="rounded-lg border border-slate-200 bg-slate-50/40 p-4">
                  <h4 className="border-b border-slate-200 pb-2 font-display text-sm font-bold text-slate-900">
                    Grup {letter}
                  </h4>
                  <div className="mt-2.5 space-y-2">
                    {slots.map((slotIdx) => {
                      const tid = group?.teamIds[slotIdx];
                      const team = tid ? state.teams[tid] : null;
                      return (
                        <div
                          key={slotIdx}
                          className={`flex items-center justify-between rounded border px-2.5 py-2 text-xs ${
                            team
                              ? 'border-slate-200 bg-white text-slate-900'
                              : 'border-dashed border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          {team ? (
                            <>
                              <span className="truncate font-semibold">
                                {team.flag} {team.name}
                              </span>
                              <span className="ml-2 font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                                {team.confederation} · #{team.rank}
                              </span>
                            </>
                          ) : (
                            <span>Slot {letter}{slotIdx + 1} · Menunggu Pot {slotIdx + 1}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
