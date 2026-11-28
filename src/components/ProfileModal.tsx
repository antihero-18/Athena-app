import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cloud, KeyRound, LogOut, Moon, Sun, UserCheck, X } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { Department } from '../types/academic';
import { SWISS_EASE } from '../utils/metrics';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
}

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

export function ProfileModal({ open, onClose }: ProfileModalProps) {
  const {
    currentUser,
    firebaseUser,
    cloudSyncStatus,
    darkMode,
    toggleDarkMode,
    updateProfile,
    updateUserPassword,
    signInWithGoogle,
    switchPersona,
    logout,
  } = useAcademic();

  const [tab, setTab] = useState<'profile' | 'security' | 'workspace'>('profile');

  // Profile fields
  const [name, setName] = useState('');
  const [department, setDepartment] = useState<Department>('Computer Science');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Password fields
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (currentUser && open) {
      setName(currentUser.name);
      setDepartment(currentUser.department);
      setPhone(currentUser.phone ?? '');
      setBio(currentUser.bio ?? '');
      setProfileMsg(null);
      setPwMsg(null);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    }
  }, [currentUser, open]);

  if (!currentUser) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateProfile({ name, department, phone, bio });
    if (res.ok) {
      setProfileMsg({ type: 'ok', text: res.message ?? 'Profile saved.' });
    } else {
      setProfileMsg({ type: 'err', text: res.error ?? 'Failed to update profile.' });
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setPwMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    const res = await updateUserPassword(currentPw, newPw);
    if (res.ok) {
      setPwMsg({ type: 'ok', text: res.message ?? 'Password updated.' });
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } else {
      setPwMsg({ type: 'err', text: res.error ?? 'Could not update password.' });
    }
  };

  const handleConnectCloud = async () => {
    await signInWithGoogle();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.42, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.42, ease: SWISS_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Account & Preferences
                </h2>
                <p className="mt-0.5 font-mono-tabular text-xs text-[#737373]">
                  {currentUser.academicId} · {currentUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close account modal"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-[#737373] hover:border-[#E5E5E5] hover:text-[#0A0A0A] dark:hover:border-[#262626] dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Section Tabs */}
            <div className="mt-4 inline-flex w-full items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <button
                type="button"
                onClick={() => setTab('profile')}
                className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
                  tab === 'profile'
                    ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                }`}
              >
                Profile
              </button>
              <button
                type="button"
                onClick={() => setTab('security')}
                className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
                  tab === 'security'
                    ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                }`}
              >
                Password
              </button>
              <button
                type="button"
                onClick={() => setTab('workspace')}
                className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
                  tab === 'workspace'
                    ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                    : 'text-[#737373] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                }`}
              >
                Sync & App
              </button>
            </div>

            {/* Tab 1: Edit Profile */}
            {tab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="prof-name"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Full Name
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="prof-dept"
                      className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                    >
                      Department
                    </label>
                    <select
                      id="prof-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value as Department)}
                      className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="prof-phone"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Phone Contact
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (415) 555-0100"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prof-bio"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Academic Bio
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Research focus, office hours, or academic note..."
                    className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                {profileMsg && (
                  <p
                    className={`text-xs font-medium ${
                      profileMsg.type === 'ok'
                        ? 'text-[#16A34A] dark:text-[#3B6824]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {profileMsg.text}
                  </p>
                )}

                <button
                  type="submit"
                  className="h-11 w-full rounded-lg bg-[#0A0A0A] text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  Save Profile Changes
                </button>
              </form>
            )}

            {/* Tab 2: Update Password */}
            {tab === 'security' && (
              <form onSubmit={handleSavePassword} className="mt-5 space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3.5 py-2.5 text-xs dark:border-[#262626] dark:bg-[#0A0A0A]">
                  <span className="flex items-center gap-2 text-[#737373]">
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Credential Status</span>
                  </span>
                  <span className="font-mono-tabular text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {currentUser.passwordUpdatedAt
                      ? `Updated ${new Date(currentUser.passwordUpdatedAt).toLocaleDateString()}`
                      : 'Active'}
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="pw-current"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Current Password
                  </label>
                  <input
                    id="pw-current"
                    type="password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    placeholder="Enter current password"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pw-new"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    New Password (minimum 8 characters)
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pw-confirm"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="pw-confirm"
                    type="password"
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    placeholder="Re-enter new password"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                {pwMsg && (
                  <p
                    className={`text-xs font-medium ${
                      pwMsg.type === 'ok'
                        ? 'text-[#16A34A] dark:text-[#3B6824]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {pwMsg.text}
                  </p>
                )}

                <button
                  type="submit"
                  className="h-11 w-full rounded-lg bg-[#0A0A0A] text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  Update Password
                </button>
              </form>
            )}

            {/* Tab 3: Cloud Sync, Persona Switcher, Theme & Sign Out */}
            {tab === 'workspace' && (
              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Cloud className="h-4 w-4 text-[#0A0A0A] dark:text-[#FAFAFA]" />
                      <span className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        Firebase Cloud Sync
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        cloudSyncStatus === 'connected'
                          ? 'bg-[#16A34A] dark:bg-[#254117] text-white'
                          : 'bg-[#737373] text-white'
                      }`}
                    >
                      {cloudSyncStatus === 'connected'
                        ? 'Synced Live'
                        : cloudSyncStatus === 'syncing'
                        ? 'Syncing'
                        : 'Local Storage'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#737373]">
                    {firebaseUser
                      ? `Connected as ${firebaseUser.email}`
                      : 'Sign in with Google to synchronize all grades, attendance, and announcements across sessions.'}
                  </p>
                  {!firebaseUser && (
                    <button
                      type="button"
                      onClick={handleConnectCloud}
                      className="mt-3 h-10 w-full rounded-lg bg-[#0A0A0A] text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                    >
                      Connect Google Cloud Sync
                    </button>
                  )}
                </div>

                {/* Role Persona Switcher */}
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[#737373]">
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Switch Active Role View</span>
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Student', email: 'maya@student.edu' },
                      { label: 'Lecturer', email: 'prof.henrik@lecturer.edu' },
                      { label: 'Admin', email: 'director@admin.edu' },
                    ].map((p) => (
                      <button
                        key={p.email}
                        type="button"
                        onClick={() => {
                          switchPersona(p.email);
                          onClose();
                        }}
                        className={`h-10 rounded-lg border text-xs font-medium transition-colors ${
                          currentUser.email.toLowerCase() === p.email
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                            : 'border-[#E5E5E5] text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Theme + Sign Out Row */}
                <div className="grid grid-cols-2 gap-2 border-t border-[#E5E5E5] pt-4 dark:border-[#262626]">
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E5E5E5] text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      void logout();
                    }}
                    className="flex h-11 items-center justify-center gap-2 rounded-lg border border-[#DC2626]/30 text-xs font-medium text-[#DC2626] hover:bg-[#DC2626]/5"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
