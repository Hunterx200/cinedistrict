import React, { useState } from 'react';
import { X, Lock, Mail, User as UserIcon, Sparkles, Phone, KeyRound, CheckCircle2 } from 'lucide-react';
import {
  AuthUser,
  loginApi,
  registerApi,
  sendOtpApi,
  setAuthToken,
  verifyOtpApi,
} from '../services/api';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: AuthUser) => void;
}

type AuthTab = 'password' | 'email-otp' | 'phone-otp';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onAuthSuccess }) => {
  const [tab, setTab] = useState<AuthTab>('email-otp');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpHint, setOtpHint] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const resetOtpState = () => {
    setOtpSentTo(null);
    setOtpCode('');
    setOtpHint('');
    setError('');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await loginApi(email, password)
          : await registerApi(name, email, password);
      setAuthToken(res.token);
      onAuthSuccess(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setOtpHint('');
    setLoading(true);
    const channel = tab === 'phone-otp' ? 'phone' : 'email';
    const rawId = channel === 'phone' ? phone : email;
    try {
      const res = await sendOtpApi(channel, rawId);
      setOtpSentTo(res.identifier);
      if (res.delivery === 'dev-preview' && res.devOtp) {
        setOtpHint(`Test OTP (SMTP/SMS not set in .env): ${res.devOtp}`);
      } else {
        setOtpHint(
          channel === 'email'
            ? `6-digit OTP sent to ${res.identifier}`
            : `6-digit SMS OTP sent to ${res.identifier}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSentTo) return;
    setError('');
    setLoading(true);
    const channel = tab === 'phone-otp' ? 'phone' : 'email';
    try {
      const res = await verifyOtpApi(channel, otpSentTo, otpCode, name.trim() || undefined);
      setAuthToken(res.token);
      onAuthSuccess(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setTab('password');
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="theme-surface w-full max-w-md rounded-3xl bg-[#11141E] border border-white/15 p-6 sm:p-7 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF6B84]">
              CineDistrict Account
            </p>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              Sign in or Verify
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white cursor-pointer"
            aria-label="Close auth modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setTab('email-otp');
              resetOtpState();
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              tab === 'email-otp' ? 'bg-[#F84464] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Gmail OTP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('phone-otp');
              resetOtpState();
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              tab === 'phone-otp' ? 'bg-[#F84464] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Phone OTP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('password');
              resetOtpState();
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              tab === 'password' ? 'bg-[#F84464] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Password</span>
          </button>
        </div>

        {/* GMAIL / PHONE OTP FLOW */}
        {(tab === 'email-otp' || tab === 'phone-otp') && (
          <form onSubmit={otpSentTo ? handleVerifyOtp : handleSendOtp} className="space-y-3.5">
            {!otpSentTo ? (
              <>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Name (optional for new users)"
                    className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                  />
                </div>

                {tab === 'email-otp' ? (
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                    />
                  </div>
                ) : (
                  <div className="relative">
                    <Phone className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                    />
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs">
                  <span className="text-zinc-300 truncate">
                    Verifying: <strong className="text-white">{otpSentTo}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={resetOtpState}
                    className="text-[#FF6B84] hover:underline font-semibold shrink-0 ml-2 cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                <div className="relative">
                  <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-base font-mono tracking-[0.25em] text-white placeholder:text-zinc-500 placeholder:tracking-normal outline-none"
                  />
                </div>
              </>
            )}

            {otpHint && (
              <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{otpHint}</span>
              </p>
            )}

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-[#F84464]/20 cursor-pointer"
            >
              {loading
                ? 'Please wait...'
                : otpSentTo
                ? 'Verify OTP & Sign In'
                : 'Send 6-Digit OTP'}
            </button>
          </form>
        )}

        {/* PASSWORD LOGIN / SIGN UP FLOW */}
        {tab === 'password' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/30 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Gmail / Email address"
                  className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (6+ chars)"
                  className="w-full bg-white/[0.05] border border-white/10 focus:border-[#F84464] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none"
                />
              </div>

              {error && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F84464] to-[#E12D4E] hover:brightness-110 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-[#F84464]/20 cursor-pointer"
              >
                {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          </div>
        )}

        {/* Quick Demo Credentials */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Quick Demo Accounts:
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('demo@cinedistrict.in', 'demo123')}
              className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs text-zinc-200 text-left cursor-pointer"
            >
              <div className="font-bold text-white">Demo User (Sanu)</div>
              <div className="text-[10px] text-zinc-400 truncate">demo@cinedistrict.in</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin@cinedistrict.in', 'admin123')}
              className="px-3 py-2 rounded-xl bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/25 text-xs text-amber-200 text-left cursor-pointer"
            >
              <div className="font-bold text-amber-300">Admin Panel</div>
              <div className="text-[10px] text-amber-300/80 truncate">admin@cinedistrict.in</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
