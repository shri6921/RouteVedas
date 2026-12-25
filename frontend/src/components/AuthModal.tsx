import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Eye, EyeOff, LockKeyhole, LogIn, Mail, Play, Route, User, UserPlus, X, Zap } from 'lucide-react';
import { authDemo, authLogin, authSignup, AuthUser } from '../api/client';

interface AuthModalProps {
  open: boolean;
  initialTab?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export default function AuthModal({ open, initialTab = 'login', onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'signup'>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError('');
    }
  }, [open, initialTab]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = tab === 'login'
        ? await authLogin(email, password)
        : await authSignup(name, email, password);
      onAuthenticated(response.user);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setLoading(true);
    try {
      const response = await authDemo();
      onAuthenticated(response.user);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start demo session');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md auth-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="auth-modal-card w-full max-w-[820px] min-h-[580px] grid md:grid-cols-[0.82fr_1.18fr] rounded-[28px] bg-slate-900 border border-white/10 shadow-[0_30px_100px_rgba(0,0,0,.65)] overflow-hidden">
        <aside className="auth-modal-story relative hidden md:flex flex-col justify-between overflow-hidden p-8 bg-[#10231f]">
          <div className="auth-grid absolute inset-0 opacity-50" />
          <div className="auth-glow absolute -left-24 top-20 h-72 w-72 rounded-full bg-emerald-400/25 blur-[90px]" />
          <div className="relative flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-400 text-slate-950 flex items-center justify-center shadow-[0_0_35px_rgba(52,211,153,.35)]">
              <Zap className="w-5 h-5" fill="currentColor" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">RouteVedas</span>
          </div>
          <div className="relative">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              <Route className="w-3.5 h-3.5" />
              Smarter EV journeys
            </div>
            <h2 className="text-3xl font-semibold leading-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,.6)]">Every route,<br />better planned.</h2>
            <p className="mt-4 max-w-xs text-base leading-7 text-slate-100 font-medium drop-shadow-[0_2px_8px_rgba(0,0,0,.9)]">
              Plan charging stops, compare routes and keep your journey history in one place.
            </p>
          </div>
          <div className="relative flex items-center gap-3 text-xs text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,.8)]" />
            Live route intelligence
          </div>
        </aside>

        <section className="relative flex flex-col bg-slate-900 p-6 sm:p-9">
          <button type="button" onClick={onClose} aria-label="Close authentication" className="absolute right-5 top-5 p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-4 h-4" />
          </button>
          <div className="mt-2 pr-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-400">{tab === 'login' ? 'Welcome back' : 'Join RouteVedas'}</p>
            <h3 className="mt-2 text-2xl font-semibold text-white">{tab === 'login' ? 'Sign in to continue' : 'Create your account'}</h3>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800">
            <button type="button" onClick={() => { setTab('login'); setError(''); }} className={`py-2.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${tab === 'login' ? 'bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/15' : 'text-slate-400 hover:text-white'}`}>
              <LogIn className="w-3.5 h-3.5" /> Sign in
            </button>
            <button type="button" onClick={() => { setTab('signup'); setError(''); }} className={`py-2.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${tab === 'signup' ? 'bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/15' : 'text-slate-400 hover:text-white'}`}>
              <UserPlus className="w-3.5 h-3.5" /> Sign up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {tab === 'signup' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-2">Full name</label>
                <div className="auth-field-shell relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input type="text" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" className="auth-field w-full h-11 pl-10 pr-3 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
                </div>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-2">Email address</label>
              <div className="auth-field-shell relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="auth-field w-full h-11 pl-10 pr-3 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-2">Password</label>
              <div className="auth-field-shell relative">
                <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input type={showPassword ? 'text' : 'password'} required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimum 6 characters" className="auth-field w-full h-11 pl-10 pr-11 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">{error}</div>}

            <button type="submit" disabled={loading} className="group w-full h-11 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold transition disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10">
              {loading ? 'Please wait...' : tab === 'login' ? 'Sign in to RouteVedas' : 'Create free account'}
              {!loading && <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-[9px] font-bold tracking-[0.16em] text-slate-500">
            <span className="h-px flex-1 bg-slate-800" /><span>OR EXPLORE INSTANTLY</span><span className="h-px flex-1 bg-slate-800" />
          </div>
          <button type="button" disabled={loading} onClick={handleDemo} className="w-full h-11 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60">
            <Play className="w-3.5 h-3.5 text-emerald-400" /> Continue as Demo / Judge User
          </button>
        </section>
      </div>
    </div>,
    document.body
  );
}
