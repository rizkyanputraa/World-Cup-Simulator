import { useState, type FormEvent } from 'react';
import {
  Archive,
  Check,
  Edit3,
  FolderPlus,
  Layers,
  Sparkles,
  Star,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { HallOfFameEntry } from '../engine/awards';
import { formatIndonesianDate } from '../engine/calendar';
import type { TournamentPhase, TournamentState } from '../engine/types';
import { MAX_TOURNAMENT_SLOTS, type TournamentSlotSummary } from '../lib/tournamentPersistence';

interface ArchiveAndSlotsViewProps {
  activeSlotId: string;
  activeSlotName: string;
  state: TournamentState;
  slots: TournamentSlotSummary[];
  hallOfFame: HallOfFameEntry[];
  busy: boolean;
  isCloudStorage: boolean;
  onCreateSlot: (name: string) => Promise<void>;
  onSwitchSlot: (slotId: string) => Promise<void>;
  onRenameSlot: (slotId: string, name: string) => Promise<void>;
  onDeleteSlot: (slotId: string) => Promise<void>;
  onArchiveCurrentEdition: () => Promise<void>;
  onDeleteHallOfFameEntry: (entryId: string) => Promise<void>;
}

function getPhaseLabel(phase: TournamentPhase): string {
  switch (phase) {
    case 'QUALIFICATION':
      return 'Kualifikasi 6 Konfederasi';
    case 'WC_DRAW_READY':
    case 'WC_DRAW_IN_PROGRESS':
      return 'Pengundian Grup Piala Dunia';
    case 'WC_GROUP_STAGE':
      return 'Fase Grup Piala Dunia';
    case 'WC_KNOCKOUT':
      return 'Fase Gugur Piala Dunia';
    case 'COMPLETED':
      return 'Turnamen Selesai';
  }
}

export function ArchiveAndSlotsView({
  activeSlotId,
  activeSlotName,
  state,
  slots,
  hallOfFame,
  busy,
  isCloudStorage,
  onCreateSlot,
  onSwitchSlot,
  onRenameSlot,
  onDeleteSlot,
  onArchiveCurrentEdition,
  onDeleteHallOfFameEntry,
}: ArchiveAndSlotsViewProps) {
  const [newSlotName, setNewSlotName] = useState('');
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editDraftName, setEditDraftName] = useState('');
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null);
  const [confirmDeleteHofId, setConfirmDeleteHofId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newSlotName.trim();
    if (!trimmed) {
      setLocalError('Masukkan nama slot simpanan terlebih dahulu.');
      return;
    }
    setLocalError(null);
    await onCreateSlot(trimmed);
    setNewSlotName('');
  };

  const handleRenameSubmit = async (slotId: string) => {
    const trimmed = editDraftName.trim();
    if (!trimmed) {
      setLocalError('Nama slot tidak boleh kosong.');
      return;
    }
    setLocalError(null);
    await onRenameSlot(slotId, trimmed);
    setEditingSlotId(null);
  };

  const currentEditionArchived =
    state.phase === 'COMPLETED' &&
    state.championTeamId !== null &&
    hallOfFame.some(
      (entry) =>
        entry.slotId === activeSlotId &&
        entry.completedDay === state.currentDay &&
        entry.championTeamId === state.championTeamId
    );

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-slate-950 p-6 text-white">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-semibold text-emerald-400">
              Multi-Slot Save &amp; Arsip Juara Antar-Edisi
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              Manajemen Slot &amp; Hall of Fame
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
              Jalankan beberapa skenario Piala Dunia 2026 sekaligus secara terpisah dan abadikan setiap juara beserta peraih penghargaan individu ke dalam Hall of Fame. Tersimpan otomatis di{' '}
              <span className="font-semibold text-white">
                {isCloudStorage ? 'Cloud Firestore' : 'Basis Data Lokal'}
              </span>
              .
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-3 text-xs shrink-0">
            <p className="text-[11px] text-slate-400">Slot Aktif Saat Ini</p>
            <p className="mt-0.5 font-display text-sm font-bold text-emerald-400">{activeSlotName}</p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {slots.length} / {MAX_TOURNAMENT_SLOTS} Slot Terpakai · {hallOfFame.length} Juara Terarsip
            </p>
          </div>
        </div>
      </section>

      {localError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {localError}
        </div>
      )}

      {/* Section 1: Save Slots Manager */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <Layers className="mt-0.5 h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Daftar Slot Simpanan ({slots.length}/{MAX_TOURNAMENT_SLOTS})
              </h3>
              <p className="text-xs text-slate-500">
                Setiap slot memiliki jadwal, klasemen, peringkat FIFA, dan undian Piala Dunia yang berdiri sendiri.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateSubmit} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              maxLength={60}
              value={newSlotName}
              onChange={(e) => setNewSlotName(e.target.value)}
              placeholder="Nama slot baru (mis. Skenario Asia)"
              aria-label="Nama slot simpanan baru"
              disabled={busy || slots.length >= MAX_TOURNAMENT_SLOTS}
              className="w-60 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={busy || slots.length >= MAX_TOURNAMENT_SLOTS}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Buat Slot Baru</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {slots.map((slot) => {
            const isActive = slot.slotId === activeSlotId;
            const isEditing = editingSlotId === slot.slotId;
            const isConfirmDelete = confirmDeleteSlotId === slot.slotId;

            return (
              <article
                key={slot.slotId}
                className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                  isActive
                    ? 'border-emerald-500 bg-emerald-50/35'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={60}
                          value={editDraftName}
                          onChange={(e) => setEditDraftName(e.target.value)}
                          aria-label={`Ubah nama slot ${slot.slotName}`}
                          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRenameSubmit(slot.slotId)}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSlotId(null)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <h4 className="truncate font-display text-base font-bold text-slate-900">
                            {slot.slotName}
                          </h4>
                          <p className="text-[11px] font-medium text-slate-500">
                            {getPhaseLabel(slot.phase)}
                          </p>
                        </div>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                            <Check className="h-3 w-3" />
                            <span>Aktif</span>
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 bg-white/80 p-3 font-mono text-xs tabular-nums">
                    <div>
                      <p className="text-[10px] font-sans text-slate-500">Tanggal</p>
                      <p className="font-semibold text-slate-900">
                        {formatIndonesianDate(slot.currentDay, true)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans text-slate-500">Lolos PD</p>
                      <p className="font-semibold text-emerald-700">{slot.qualifiedCount}/48</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-sans text-slate-500">Laga Selesai</p>
                      <p className="font-semibold text-slate-900">{slot.totalPlayedMatches}</p>
                    </div>
                  </div>

                  {slot.championTeamId && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <Trophy className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span className="truncate font-semibold">
                        Juara: {slot.championFlag} {slot.championName ?? slot.championTeamId}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                  {!isActive ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onSwitchSlot(slot.slotId)}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
                    >
                      Buka Slot Ini
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      Sedang dimainkan
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    {!isEditing && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingSlotId(slot.slotId);
                          setEditDraftName(slot.slotName);
                          setConfirmDeleteSlotId(null);
                        }}
                        aria-label={`Ubah nama slot ${slot.slotName}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Ubah Nama</span>
                      </button>
                    )}

                    {slots.length > 1 && (
                      isConfirmDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              await onDeleteSlot(slot.slotId);
                              setConfirmDeleteSlotId(null);
                            }}
                            className="rounded-md bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSlotId(null)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDeleteSlotId(slot.slotId);
                            setEditingSlotId(null);
                          }}
                          aria-label={`Hapus slot ${slot.slotName}`}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Hapus</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Cross-Tournament Hall of Fame */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Archive className="mt-0.5 h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Hall of Fame Antar-Turnamen ({hallOfFame.length} Edisi)
              </h3>
              <p className="text-xs text-slate-500">
                Catatan juara Piala Dunia, runner-up, peringkat 3, dan peraih penghargaan individu dari setiap edisi yang selesai.
              </p>
            </div>
          </div>

          {state.phase === 'COMPLETED' && state.championTeamId && !currentEditionArchived && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onArchiveCurrentEdition()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 shrink-0"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Simpan Edisi Aktif ke Hall of Fame</span>
            </button>
          )}
        </div>

        {hallOfFame.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <Trophy className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-display text-sm font-bold text-slate-800">
              Hall of Fame Masih Kosong
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Selesaikan turnamen hingga Final Piala Dunia 2026 di slot mana pun untuk mencatat juara dunia serta pemenang Sepatu Emas, Raja Assist, dan Bola Emas di sini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {hallOfFame.map((entry) => {
              const isConfirmDelete = confirmDeleteHofId === entry.id;
              return (
                <article
                  key={entry.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4 text-white">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-amber-400">
                        {entry.slotName} · Selesai {entry.completedDateLabel}
                      </p>
                      <h4 className="mt-1 truncate font-display text-xl font-bold text-white">
                        {entry.championFlag} {entry.championName}
                      </h4>
                    </div>
                    <div className="text-right shrink-0">
                      <Trophy className="ml-auto h-5 w-5 text-amber-400" />
                      <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                        {entry.totalMatchesPlayed} Laga
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4 p-5 text-xs">
                    {/* Podium 2 & 3 */}
                    <div className="flex flex-wrap gap-6 border-b border-slate-100 pb-3">
                      <div>
                        <span className="text-slate-500">Runner-up:</span>{' '}
                        <span className="font-semibold text-slate-900">
                          {entry.runnerUpFlag} {entry.runnerUpName ?? '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Peringkat 3:</span>{' '}
                        <span className="font-semibold text-slate-900">
                          {entry.thirdPlaceFlag} {entry.thirdPlaceName ?? '-'}
                        </span>
                      </div>
                    </div>

                    {/* Individual Awards */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                          <Trophy className="h-3 w-3" />
                          <span>SEPATU EMAS</span>
                        </p>
                        {entry.goldenBoot ? (
                          <>
                            <p className="mt-1 truncate font-semibold text-slate-900">
                              {entry.goldenBoot.playerName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {entry.goldenBoot.teamFlag} {entry.goldenBoot.teamId} ·{' '}
                              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                {entry.goldenBoot.value} Gol
                              </span>
                            </p>
                          </>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-400">-</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="flex items-center gap-1 text-[10px] font-semibold text-sky-700">
                          <Sparkles className="h-3 w-3" />
                          <span>RAJA ASSIST</span>
                        </p>
                        {entry.topAssist ? (
                          <>
                            <p className="mt-1 truncate font-semibold text-slate-900">
                              {entry.topAssist.playerName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {entry.topAssist.teamFlag} {entry.topAssist.teamId} ·{' '}
                              <span className="font-mono font-bold text-sky-700 tabular-nums">
                                {entry.topAssist.value} Assist
                              </span>
                            </p>
                          </>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-400">-</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <p className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <Star className="h-3 w-3" />
                          <span>BOLA EMAS</span>
                        </p>
                        {entry.bestPlayer ? (
                          <>
                            <p className="mt-1 truncate font-semibold text-slate-900">
                              {entry.bestPlayer.playerName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {entry.bestPlayer.teamFlag} {entry.bestPlayer.teamId} ·{' '}
                              <span className="font-mono font-bold text-slate-900 tabular-nums">
                                {Number(entry.bestPlayer.value).toFixed(2)} ({entry.bestPlayer.secondaryValue} MOTM)
                              </span>
                            </p>
                          </>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-400">-</p>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      {isConfirmDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              await onDeleteHallOfFameEntry(entry.id);
                              setConfirmDeleteHofId(null);
                            }}
                            className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Ya, Hapus Arsip
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHofId(null)}
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteHofId(entry.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Hapus Arsip</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
