import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Cloud, FlaskConical, KeyRound, UserPlus } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { Department } from '../types/academic';
import { triggerHaptic } from '../utils/haptics';
import { SWISS_EASE } from '../utils/metrics';
import { AthenaMark } from './AthenaMark';
import { SWISS_TAP_TRANSITION } from './SwissMotion';
import { ThemeToggleIcon } from './ThemeToggleIcon';

const SANDBOX_ROLES = [
  { label: 'Student Sandbox (maya@student.edu)', email: 'maya@student.edu' },
  { label: 'Faculty Sandbox (prof.henrik@lecturer.edu)', email: 'prof.henrik@lecturer.edu' },
  { label: 'Registrar Sandbox (director@admin.edu)', email: 'director@admin.edu' },
];

const DEPARTMENTS: Department[] = ['Computer Science', 'Economics', 'Engineering', 'Design'];

export function LoginView() {
  const {
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    signInWithGoogle,
    enterSandbox,
    darkMode,
    toggleDarkMode,
  } = useAcademic();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState<Department>('Computer Science');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    if (mode === 'signup') {
      const res = await registerWithEmail({ name, email, password, department });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error ?? 'Registration failed.');
      } else if (res.message) {
        setNotice(res.message);
      }
      return;
    }

    const res = await signInWithEmail(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Authentication failed.');
    }
  };

  const handleReset = async () => {
    setError(null);
    setNotice(null);
    const res = await resetPassword(email);
    if (!res.ok) {
      setError(res.error ?? 'Password reset failed.');
    } else if (res.message) {
      setNotice(res.message);
    }
  };

  const handleGoogleLogin = async () => {
    triggerHaptic('medium');
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    const res = await signInWithGoogle();
    setGoogleLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Google Cloud Sign-In failed.');
    }
  };

  const handleSandboxEnter = (presetEmail: string) => {
    setError(null);
    setNotice(null);
    const res = enterSandbox(presetEmail);
    if (!res.ok) {
      setError(res.error ?? 'Unable to open sandbox.');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      transition={{ duration: 0.42, ease: SWISS_EASE }}
      className="relative flex min-h-screen w-full flex-col items-center justify-center bg-white px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] dark:bg-[#0A0A0A]"
    >
      {/* Top-right monochrome theme toggle */}
      <div className="fixed right-6 top-[max(1.5rem,env(safe-area-inset-top))]">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          transition={SWISS_TAP_TRANSITION}
          onClick={toggleDarkMode}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] dark:focus-visible:outline-[#FAFAFA]"
        >
          <ThemeToggleIcon darkMode={darkMode} className="h-4 w-4" />
        </motion.button>
      </div>

      <div className="w-full max-w-[440px]">
        {/* Institutional Header */}
        <div className="mb-7">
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
            Sign in with your verified institutional account or open a local preview workspace.
          </p>
        </div>

        {/* Monochrome Swiss Card */}
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-6 sm:p-7 dark:border-[#262626] dark:bg-[#141414]">
          {/* Mode Tabs */}
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-[#E5E5E5] bg-white p-1 dark:border-[#262626] dark:bg-[#0A0A0A]">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => {
                triggerHaptic('light');
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'signin'
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
              }`}
            >
              Sign In
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => {
                triggerHaptic('light');
                setMode('signup');
                setError(null);
                setNotice(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'signup'
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
              }`}
            >
              Create Account
            </motion.button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'signup' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="login-name"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Full Name
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Maya Lin"
                    autoComplete="name"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-white px-3 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-dept"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Department
                  </label>
                  <select
                    id="login-dept"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as Department)}
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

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
                placeholder="you@university.edu"
                autoComplete="email"
                className="h-11 w-full rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                >
                  Password
                </label>
                {mode === 'signin' && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={handleReset}
                    className="inline-flex items-center gap-1 text-[11px] text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>Reset Password</span>
                  </motion.button>
                )}
              </div>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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

            {notice && (
              <div
                role="status"
                className="rounded-lg border border-[#16A34A]/30 bg-[#16A34A]/5 px-3.5 py-2.5 text-xs font-medium text-[#16A34A] dark:border-[#3B6824]/40 dark:text-[#3B6824]"
              >
                {notice}
              </div>
            )}

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#FAFAFA] dark:text-[#0A0A0A] dark:focus-visible:outline-[#FAFAFA]"
            >
              {mode === 'signup' ? (
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              )}
              <span>
                {submitting
                  ? 'Authenticating...'
                  : mode === 'signup'
                  ? 'Provision Account'
                  : 'Sign In'}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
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
            </motion.button>
          </form>

          {/* Local Sandbox Preview Section (Offline/Local Only) */}
          <div className="mt-6 border-t border-[#E5E5E5] pt-5 dark:border-[#262626]">
            <div className="mb-3 flex items-center gap-1.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Sandbox Preview (Local Only · No Cloud Sync)</span>
            </div>
            <div className="flex flex-col gap-2">
              {SANDBOX_ROLES.map((item) => (
                <motion.button
                  key={item.email}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={() => handleSandboxEnter(item.email)}
                  className="flex h-10 w-full items-center justify-between rounded-lg border border-[#E5E5E5] bg-white px-3.5 text-left text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                >
                  <span className="truncate">{item.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#737373]" strokeWidth={1.75} />
                </motion.button>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-[#737373] dark:text-[#737373]">
          Standard emails register as Student · @lecturer &amp; @admin map automatically
        </p>
      </div>
    </motion.div>
  );
}
