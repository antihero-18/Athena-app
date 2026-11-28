import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Search, X } from 'lucide-react';
import { useAcademic } from '../../context/AcademicContext';
import { Department, Role } from '../../types/academic';
import { SWISS_EASE } from '../../utils/metrics';

type RoleFilter = 'all' | Role;

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

export function AdminUsers() {
  const { currentUser, users, addUser, updateUserRole } = useAcademic();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Add User modal form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState<Department>('Computer Science');
  const [formError, setFormError] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: users.length,
      student: users.filter((u) => u.role === 'student').length,
      lecturer: users.filter((u) => u.role === 'lecturer').length,
      admin: users.filter((u) => u.role === 'admin').length,
    }),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.academicId.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, search]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await addUser({
      name: newName,
      email: newEmail,
      department: newDept,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'Could not create user.');
      return;
    }
    setNewName('');
    setNewEmail('');
    setNewDept('Computer Science');
    setFormError(null);
    setIsModalOpen(false);
  };

  const handleRoleChange = async (userId: string, nextRole: Role) => {
    const res = await updateUserRole(userId, nextRole);
    setRoleFeedback({
      type: res.ok ? 'ok' : 'error',
      text: res.ok
        ? res.message ?? 'User role updated.'
        : res.error ?? 'Could not update role.',
    });
  };

  const roleFilterOptions: { id: RoleFilter; label: string }[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'student', label: `Students (${counts.student})` },
    { id: 'lecturer', label: `Lecturers (${counts.lecturer})` },
    { id: 'admin', label: `Admins (${counts.admin})` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-[#FAFAFA]">
            Users & Roles Directory
          </h1>
          <p className="mt-1 text-sm text-[#737373] dark:text-[#A3A3A3]">
            Provision students, faculty lecturers, and administrative accounts
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setIsModalOpen(true);
          }}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add User</span>
        </button>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, ID, or department..."
            aria-label="Search directory"
            className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] pl-10 pr-3.5 text-sm text-[#0A0A0A] placeholder:text-[#A3A3A3] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:placeholder:text-[#525252] dark:focus:border-[#FAFAFA]"
          />
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#141414]">
          {roleFilterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRoleFilter(opt.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                roleFilter === opt.id
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {roleFeedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            roleFeedback.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          <span>{roleFeedback.text}</span>
          <button
            type="button"
            onClick={() => setRoleFeedback(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {filteredUsers.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            No matching directory records found.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setRoleFilter('all');
            }}
            className="mt-3 rounded-lg border border-[#E5E5E5] px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Directory Cards (< 768px) */}
          <div className="space-y-3 md:hidden">
            {filteredUsers.map((u) => (
              <div
                key={u.id}
                className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-5 dark:border-[#262626] dark:bg-[#141414]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-xs font-medium text-[#737373]">
                      {u.academicId} · {u.department}
                    </div>
                    <h2 className="mt-1 truncate font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {u.name}
                    </h2>
                    <p className="mt-0.5 truncate font-mono-tabular text-xs text-[#737373]">
                      {u.email}
                    </p>
                  </div>
                  <select
                    aria-label={`Role for ${u.name}`}
                    value={u.role}
                    disabled={u.id === currentUser?.id}
                    title={
                      u.id === currentUser?.id
                        ? 'Cannot modify your own active session role'
                        : 'Assign user role in Firestore'
                    }
                    onChange={(e) => void handleRoleChange(u.id, e.target.value as Role)}
                    className="h-8 shrink-0 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium capitalize text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  >
                    <option value="student">Student</option>
                    <option value="lecturer">Lecturer</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Users Table (>= 768px) */}
          <div className="hidden overflow-x-auto rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] md:block dark:border-[#262626] dark:bg-[#141414]">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E5E5] text-xs font-medium text-[#737373] dark:border-[#262626] dark:text-[#A3A3A3]">
                  <th className="px-6 py-3.5">ID</th>
                  <th className="px-4 py-3.5">Name</th>
                  <th className="px-4 py-3.5">Email</th>
                  <th className="px-4 py-3.5">Department</th>
                  <th className="px-6 py-3.5 text-right">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] text-sm dark:divide-[#262626]">
                {filteredUsers.map((u) => (
                  <tr
                    key={u.id}
                    className="transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-6 py-3.5 font-mono-tabular text-xs font-medium text-[#737373] dark:text-[#A3A3A3]">
                      {u.academicId}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {u.name}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs text-[#737373] dark:text-[#A3A3A3]">
                      {u.email}
                    </td>
                    <td className="px-4 py-3.5 text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {u.department}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <select
                        aria-label={`Role for ${u.name}`}
                        value={u.role}
                        disabled={u.id === currentUser?.id}
                        title={
                          u.id === currentUser?.id
                            ? 'Cannot modify your own active session role'
                            : 'Assign user role in Firestore'
                        }
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as Role)}
                        className="h-8 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium capitalize text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                      >
                        <option value="student">Student</option>
                        <option value="lecturer">Lecturer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add User Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: SWISS_EASE }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.42, ease: SWISS_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-lg border border-[#E5E5E5] bg-white p-6 dark:border-[#262626] dark:bg-[#141414]"
            >
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-4 dark:border-[#262626]">
                <h2 className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Provision Institutional User
                </h2>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Close modal"
                  className="rounded-lg p-1.5 text-[#737373] hover:bg-black/5 hover:text-[#0A0A0A] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="add-user-name"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Full Name
                  </label>
                  <input
                    id="add-user-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Nadia Lindholm"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="add-user-email"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Institutional Email (@student, @lecturer, or @admin)
                  </label>
                  <input
                    id="add-user-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="nadia@student.edu"
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="add-user-dept"
                    className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                  >
                    Department
                  </label>
                  <select
                    id="add-user-dept"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value as Department)}
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                {formError && (
                  <p className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs font-medium text-[#DC2626]">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="h-10 rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    Create User
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
