import { Bell, CheckCheck, Trophy, X } from 'lucide-react';
import { formatIndonesianDate } from '../engine/calendar';
import { NotificationItem } from '../engine/types';

interface NotificationDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
}

export function NotificationDrawer({
  open,
  notifications,
  onClose,
  onMarkAllRead,
}: NotificationDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs">
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Pusat Notifikasi Hasil Pertandingan"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-slate-700" />
            <h2 className="font-display text-base font-bold text-slate-900">Notifikasi Pemenang & Turnamen</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Tandai Dibaca</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel notifikasi"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Bell className="h-8 w-8 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-900">Belum ada notifikasi pertandingan</p>
              <p className="mt-1 text-xs text-slate-500">
                Tekan tombol Mulai Pertandingan di Dashboard Utama untuk menjalankan simulasi dan melihat pengumuman pemenang di sini.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`px-5 py-4 transition-colors ${n.read ? 'bg-white' : 'bg-emerald-50/40'}`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-medium text-slate-600">
                    {n.category === 'CHAMPION' && <Trophy className="mr-1 inline h-3.5 w-3.5 text-amber-600" />}
                    {formatIndonesianDate(n.simDay, true)} (Hari ke-{n.simDay})
                  </span>
                  <span>{n.read ? 'Dibaca' : 'Baru'}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{n.message}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
