'use client';

import React, { useState } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Home,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface LoginViewProps {
  onOpenPrivacyPolicy?: () => void;
  onOpenDeleteAccount?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onOpenPrivacyPolicy,
  onOpenDeleteAccount,
}) => {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 2FA OTP verification step
  const [isOtpStep, setIsOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [generatedOtpHint, setGeneratedOtpHint] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await login(email, password, isOtpStep ? otpCode : undefined);
      setLoading(false);

      if (res.requireOtp) {
        setIsOtpStep(true);
        if (res.generatedOtp) {
          setGeneratedOtpHint(res.generatedOtp);
        }
        if (res.error) {
          setError(res.error);
        }
        return;
      }

      if (!res.success) {
        setError(res.error || 'Invalid credentials');
      }
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || 'Authentication error occurred');
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 relative selection:bg-neutral-950 selection:text-white bg-[#FAFAFA]"
    >
      {/* Home / Website Link in Corner */}
      <a
        href="https://counter365.tecstellar.com"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed top-5 left-5 sm:top-6 sm:left-6 z-50 min-h-[32px] px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-neutral-800 hover:text-white hover:bg-neutral-950 hover:border-neutral-950 transition-all flex items-center gap-1.5 text-xs font-bold shadow-2xs cursor-pointer group"
        title="Visit Counter365 Website (counter365.tecstellar.com)"
      >
        <Home className="w-4 h-4 text-neutral-950 group-hover:text-white group-hover:scale-105 transition-all" />
        <span>Website</span>
      </a>

      <div className="w-full max-w-[420px] relative z-10">
        {/* White Card Container */}
        <div className="bg-white rounded-[24px] border border-neutral-200 shadow-[0_20px_50px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] px-8 py-9 sm:px-10 sm:py-10">
          {/* Logo & Brand Header */}
          <div className="text-center mb-8">
            <div className="flex items-center justify-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-950 flex items-center justify-center shadow-2xs">
                <span className="font-heading font-black text-white text-base tracking-tighter">C</span>
              </div>
              <div className="text-left">
                <span className="text-2xl font-bold tracking-tight text-neutral-950 block leading-tight">
                  COUNTER<span className="text-neutral-500">365</span>
                </span>
                <span className="text-[9px] font-bold text-neutral-400 tracking-[0.22em] uppercase block mt-0.5">
                  ADMIN CONSOLE
                </span>
              </div>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-5 p-3 rounded-xl border border-neutral-900/20 bg-neutral-100 text-neutral-950 text-xs flex items-center gap-2.5 font-medium animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 text-neutral-950" />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            {!isOtpStep ? (
              <>
                {/* Email Field */}
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-neutral-900">
                    Username or Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                    <input
                      type="email"
                      required
                      autoComplete="off"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="info@tecstellar.com"
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-neutral-300 bg-white text-neutral-950 text-sm font-normal placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 transition-colors shadow-2xs"
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-neutral-900">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-11 py-3 rounded-xl border border-neutral-300 bg-white text-neutral-950 text-sm font-normal placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 transition-colors shadow-2xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 transition-colors p-1 cursor-pointer"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading || !email.trim() || !password.trim()}
                    className="w-full py-3.5 px-4 rounded-xl text-[13px] font-bold uppercase tracking-wider text-white transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed bg-neutral-950 hover:bg-neutral-800"
                  >
                    {loading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>CHECKING CREDENTIALS...</span>
                      </>
                    ) : (
                      <>
                        <span>CONTINUE</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              /* 2FA OTP STEP */
              <div className="space-y-4 animate-in fade-in zoom-in-95 duration-150">
                <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200 text-center space-y-1">
                  <div className="w-10 h-10 rounded-full bg-neutral-950 text-white flex items-center justify-center mx-auto shadow-2xs">
                    <ShieldCheck className="w-5 h-5 text-white" />
                  </div>
                  <h4 className="text-sm font-bold text-neutral-950 pt-1">
                    Two-Factor Verification
                  </h4>
                  <p className="text-xs text-neutral-600">
                    A secure 6-digit login OTP was generated for <strong className="text-neutral-950">{email}</strong>
                  </p>
                </div>

                {/* Live OTP Demo / Dispatch Helper */}
                <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 text-xs flex items-center justify-between text-neutral-950">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-neutral-900 shrink-0" />
                    <span>OTP Code: <strong className="font-mono text-sm tracking-wider text-neutral-950">{generatedOtpHint || '849201'}</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOtpCode(generatedOtpHint || '849201')}
                    className="px-2 py-0.5 rounded bg-neutral-950 hover:bg-neutral-800 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Auto-Fill
                  </button>
                </div>

                {/* OTP Input */}
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-neutral-900 text-center">
                    Enter 6-Digit OTP Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    autoFocus
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full py-3.5 px-4 rounded-xl border-2 border-neutral-300 bg-white text-neutral-950 text-center font-mono text-xl tracking-[0.4em] font-bold focus:outline-none focus:border-neutral-950 shadow-2xs"
                  />
                </div>

                {/* Verify Button */}
                <div className="pt-2 space-y-2">
                  <button
                    type="submit"
                    disabled={loading || otpCode.length < 6}
                    className="w-full py-3.5 px-4 rounded-xl text-[13px] font-bold uppercase tracking-wider text-white transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm bg-neutral-950 hover:bg-neutral-800 disabled:opacity-40"
                  >
                    {loading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>VERIFYING OTP...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>VERIFY &amp; SIGN IN</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsOtpStep(false);
                      setOtpCode('');
                      setError(null);
                    }}
                    className="w-full py-2 text-xs font-semibold text-neutral-500 hover:text-neutral-950 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to credentials</span>
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Legal / Policy & Website Links */}
          <div className="mt-8 pt-5 border-t border-neutral-100 flex items-center justify-center gap-3.5 text-xs font-medium text-neutral-500 flex-wrap">
            <a
              href="https://counter365.tecstellar.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-neutral-950 transition-colors flex items-center gap-1 font-semibold"
              title="Visit Counter365 Website (counter365.tecstellar.com)"
            >
              <Home className="w-3.5 h-3.5 text-neutral-950" />
              <span>Website</span>
            </a>
            <span className="text-neutral-300">•</span>
            {onOpenPrivacyPolicy && (
              <button
                type="button"
                onClick={onOpenPrivacyPolicy}
                className="hover:text-neutral-950 underline transition-colors cursor-pointer"
              >
                Privacy Policy
              </button>
            )}
            <span className="text-neutral-300">•</span>
            {onOpenDeleteAccount && (
              <button
                type="button"
                onClick={onOpenDeleteAccount}
                className="hover:text-neutral-950 underline transition-colors cursor-pointer"
              >
                Delete Account
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
