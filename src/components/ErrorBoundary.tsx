import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan tidak terduga pada aplikasi.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyHint = this.state.message;
      if (this.state.message.includes('Missing or insufficient permissions') || this.state.message.includes('PERMISSION_DENIED')) {
        friendlyHint =
          'Akses ke penyimpanan Cloud Firestore ditolak oleh aturan keamanan atau akun Gmail belum terverifikasi.';
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <p className="text-xs font-semibold text-rose-400">Gangguan Sinkronisasi Data</p>
            <h1 className="mt-1 font-display text-xl font-bold text-white">
              Gagal Memuat atau Menyimpan Progres
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{friendlyHint}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
