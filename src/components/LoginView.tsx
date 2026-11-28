import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Cloud } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { SWISS_EASE } from '../utils/metrics';
import { AthenaMark } from './AthenaMark';
import { ThemeToggleIcon } from './ThemeToggleIcon';

const QUICK_ROLES = [
  { label: 'Student (maya@student.edu)', email: 'maya@student.edu' },
  { label: 'Lecturer (prof.henrik@lecturer.edu)', email: 'prof.henrik@lecturer.edu' },
  { label: 'Admin (director@admin.edu)', email: 'director@admin.edu' },
];

export function LoginView() {
  const { login, signInWithGoogle, darkMode, toggleDarkMode } = useAcademic();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = login(email, password);
    if (!res.ok) {
      setError(res.error ?? 'Authentication failed.');
    } else {
      setError(null);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    const res = await signInWithGoogle();
    setGoogleLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Google Cloud Sign-In failed.');
    }
  };

  const handleQuickSwitch = (presetEmail: string) => {
    setEmail(presetEmail);
    setPassword('ethos-demo-2026');
    setError(null);
    login(presetEmail, 'ethos-demo-2026');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      transition={{ duration: 0.42, ease: SWISS_EASE }}
      className="relative flex min-h-screen w-full flex-col items-center justify-center bg-white px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] dark:bg-[#0A0A0A]"
    >
      {/* Top-right subtle monochrome theme toggle */}
      <div className="fixed right-6 top-[max(1.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={toggleDarkMode}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
        >
          <ThemeToggleIcon darkMode={darkMode} className="h-4 w-4" />
        </button>
      </div>

      <div className="w-full max-w-[440px]">
        {/* Institutional Header */}
        <div className="mb-8">
          <div className="mb-4 flex items-center gap-3">
            <AthenaMark size="md" />
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-sm font-semibold tracking-[0.16em] text-[#0A0A0A] dark:text-[#FAFAFA]">
                ATHENA
              </span>
              <span className="font-display text-xs font-medium tracking-tight text-[#737373] dark:text-[#A3A3A3]">
                Academic
              </span>
            </div>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA] [text-wrap:balance]">
            Institutional Portal
          </h1>
          <p className="mt-2 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Sign in with your institutional handle or connect Google Cloud Sync for real-time cross-device persistence.
          </p>
        </div>

        {/* Monochrome Swiss Card */}
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-7 dark:border-[#262626] dark:bg-[#141414]">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Institutional Email
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@student.edu"
                autoComplete="email"
                className="h-11 w-full rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="h-11 w-full rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#FAFAFA] dark:text-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA]"
            >
              <span>Sign In</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              disabled={googleLoading}
              onClick={handleGoogleLogin}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-4 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] disabled:opacity-50 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
            >
              <Cloud className="h-4 w-4" strokeWidth={1.75} />
              <span>
                {googleLoading
                  ? 'Connecting to Cloud Sync...'
                  : 'Continue with Google (Cloud Sync)'}
              </span>
            </button>
          </form>

          {/* Instant Role Switcher Quick-Fill */}
          <div className="mt-6 border-t border-[#E5E5E5] pt-5 dark:border-[#262626]">
            <p className="mb-3 text-xs text-[#737373] dark:text-[#A3A3A3]">
              Instant role access
            </p>
            <div className="flex flex-col gap-2">
              {QUICK_ROLES.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => handleQuickSwitch(item.email)}
                  className="flex h-10 w-full items-center justify-between rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-left text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <span className="truncate">{item.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#737373]" strokeWidth={1.75} />
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-[#737373] dark:text-[#737373]">
          Routing handles: @student · @lecturer · @admin
        </p>
      </div>
    </motion.div>
  );
}
