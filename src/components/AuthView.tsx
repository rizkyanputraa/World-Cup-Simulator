import { FormEvent, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Globe2, Lock, Mail, Sparkles, Trophy, User } from 'lucide-react';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
}

interface AuthViewProps {
  onAuthenticated: (token: string, user: AuthenticatedUser) => void;
  onFirebaseAuthenticated: (user: AuthenticatedUser) => void;
}

export function AuthView({ onAuthenticated, onFirebaseAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firebaseAuthRef = useRef<typeof import('../lib/firebaseAuth') | null>(null);

  useEffect(() => {
    let active = true;
    void import('../lib/firebaseAuth').then((mod) => {
      if (active) firebaseAuthRef.current = mod;
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      const mod = firebaseAuthRef.current ?? (await import('../lib/firebaseAuth'));
      firebaseAuthRef.current = mod;
      const fbUser = await mod.signInWithGooglePopup();
      if (!fbUser.email || !fbUser.emailVerified) {
        setError('Akun Google harus memiliki alamat email terverifikasi.');
        return;
      }
      onFirebaseAuthenticated({
        id: fbUser.uid,
        name: fbUser.name || fbUser.email.split('@')[0],
        email: fbUser.email,
      });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Jendela masuk Google ditutup sebelum selesai.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup Google diblokir oleh browser. Izinkan popup atau gunakan masuk email di bawah.');
      } else if (code === 'auth/unauthorized-domain') {
        setError(
          'Domain aplikasi ini belum terdaftar di Firebase Authentication (auth/unauthorized-domain). Silakan perbarui setup Firebase.'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setError('Login Google belum diaktifkan pada proyek Firebase Authentication ini.');
      } else {
        setError(
          code
            ? `Gagal masuk menggunakan akun Gmail / Google (${code}). Silakan coba lagi.`
            : 'Gagal masuk menggunakan akun Gmail / Google. Silakan coba lagi.'
        );
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'REGISTER' && name.trim().length < 2) {
      setError('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'LOGIN' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'LOGIN'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Gagal memproses autentikasi.');
        return;
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      } else {
        setError('Respon sesi server tidak valid.');
      }
    } catch {
      setError('Tidak dapat terhubung ke server simulasi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-900 lg:grid lg:grid-cols-12">
      {/* Left Visual Showcase Column */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-slate-950 p-8 text-white lg:col-span-7 lg:p-12">
        <img
          src="/src/assets/images/hero_stadium_2026_1796094931528.jpg"
          alt="Stadion Piala Dunia FIFA 2026"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-slate-950/80 to-emerald-950/65" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 overflow-hidden rounded-lg border border-amber-400/40 bg-slate-900 shrink-0">
            <img
              src="/src/assets/images/trophy_crest_showcase_1796098490202.jpg"
              alt="Trofi Emas Piala Dunia"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-white">FIFA 2026 Simulator</p>
            <p className="text-xs text-slate-400">Simulasi Kualifikasi &amp; Putaran Final 48 Negara</p>
          </div>
        </div>

        <div className="relative z-10 my-10 max-w-2xl">
          <p className="text-xs font-semibold tracking-wide text-emerald-400">
            6 Konfederasi · 210 Negara · Format Resmi 48 Tim
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white md:text-5xl [text-wrap:balance]">
            Kendalikan Perjalanan Menuju Trofi Piala Dunia 2026
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Masuk dengan akun email Anda untuk menyimpan progres kualifikasi pribadi, memutar pengundian bola pot secara visual, serta melacak peringkat mingguan FIFA dan statistik pemain di basis data.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 backdrop-blur-xs">
              <Globe2 className="h-5 w-5 text-emerald-400" />
              <h2 className="mt-2.5 font-display text-sm font-bold text-white">6 Wilayah Konfederasi</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                AFC, CAF, CONCACAF, CONMEBOL, OFC, dan UEFA lengkap dengan jadwal kandang-tandang.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 backdrop-blur-xs">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h2 className="mt-2.5 font-display text-sm font-bold text-white">Undian Bola Pot</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Pengundian grup kualifikasi, play-off, dan 12 grup putaran final dengan animasi bola pot.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-4 backdrop-blur-xs">
              <Trophy className="h-5 w-5 text-sky-400" />
              <h2 className="mt-2.5 font-display text-sm font-bold text-white">Peringkat Mingguan</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Perhitungan koefisien Elo FIFA otomatis diperbarui mingguan dan tersimpan permanen di Cloud Firestore.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/70">
          <div className="grid grid-cols-1 items-center sm:grid-cols-5">
            <div className="h-24 sm:col-span-2 sm:h-full">
              <img
                src="/src/assets/images/worldcup_qualifiers_map_1796098487898.jpg"
                alt="Peta Kualifikasi Enam Konfederasi"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-4 sm:col-span-3">
              <p className="font-display text-xs font-bold text-white">Progres Turnamen Tersimpan per Akun</p>
              <p className="mt-1 text-xs text-slate-400">
                Setiap akun email memiliki arsip pertandingan, histori peringkat, dan hasil pengundian tersendiri.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Right Email Auth Form Column */}
      <section className="flex flex-col justify-center bg-slate-50 px-6 py-12 sm:px-12 lg:col-span-5 lg:px-14">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-5">
            <div>
              <p className="text-xs font-semibold text-emerald-700">Akses Simulasi Turnamen</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
                {mode === 'LOGIN' ? 'Masuk dengan Email' : 'Daftar Akun Baru'}
              </h2>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('LOGIN');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'LOGIN' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('REGISTER');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'REGISTER' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {/* Google / Gmail One-Click Sign-In */}
          <div className="mt-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting || googleSubmitting}
              className="flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{googleSubmitting ? 'Menghubungkan ke Gmail...' : 'Masuk dengan Gmail / Google'}</span>
            </button>
            <p className="mt-2 text-center text-[11px] font-medium text-emerald-700">
              Direkomendasikan · Progres tersimpan permanen di Cloud Firestore (tidak hilang saat republish)
            </p>

            <div className="relative my-5 flex items-center">
              <div className="flex-1 border-t border-slate-200" />
              <span className="px-3 text-[11px] font-medium text-slate-400">atau dengan email lokal</span>
              <div className="flex-1 border-t border-slate-200" />
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'REGISTER' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Rizky Putra"
                    autoComplete="name"
                    className="w-full rounded-lg border border-slate-200 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                Alamat Email
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  className="w-full rounded-lg border border-slate-200 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                Kata Sandi
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  autoComplete={mode === 'LOGIN' ? 'current-password' : 'new-password'}
                  className="w-full rounded-lg border border-slate-200 py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute top-2.5 right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'LOGIN'
                  ? 'Masuk ke Simulator'
                  : 'Buat Akun & Mulai Simulasi'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            {mode === 'LOGIN' ? 'Belum punya akun?' : 'Sudah terdaftar?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'LOGIN' ? 'REGISTER' : 'LOGIN');
                setError(null);
              }}
              className="font-semibold text-emerald-700 hover:underline"
            >
              {mode === 'LOGIN' ? 'Daftar dengan email di sini' : 'Masuk ke akun Anda'}
            </button>
          </p>
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-center text-[11px] text-slate-500">
            Catatan: Login email/sandi tersimpan sementara di server aplikasi. Gunakan{' '}
            <strong className="text-slate-700">Masuk dengan Gmail / Google</strong> agar progres permanen saat aplikasi diperbarui atau di-republish.
          </p>
        </div>
      </section>
    </div>
  );
}
