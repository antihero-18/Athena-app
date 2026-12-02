import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FileSpreadsheet, Plus, Search, Upload, X } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { SWISS_TAP_TRANSITION, SwissGrid, SwissItem } from '../../components/SwissMotion';
import { useAcademic } from '../../context/AcademicContext';
import { Department, Role } from '../../types/academic';
import { ParsedCsvResult, ParsedUserRow, parseUsersCsv } from '../../utils/imports';
import { buildApiUrl } from '../../utils/rollingQr';

type RoleFilter = 'all' | Role;

const DEPARTMENTS: Department[] = [
  'Computer Science',
  'Economics',
  'Engineering',
  'Design',
];

const SAMPLE_USERS_CSV = `name,email,department
Nadia Lindholm,nadia@student.edu,Computer Science
Tariq Mansoor,tariq@lecturer.edu,Engineering`;

export function AdminUsers() {
  const { currentUser, firebaseUser, users, addUser, updateUserRole, bulkImportUsers } =
    useAcademic();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Add User modal form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState<Department>('Computer Science');
  const [formError, setFormError] = useState<string | null>(null);

  // Bulk CSV Import state
  const [csvText, setCsvText] = useState(SAMPLE_USERS_CSV);
  const [parsedResult, setParsedResult] = useState<ParsedCsvResult<ParsedUserRow> | null>(null);
  const [importing, setImporting] = useState(false);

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
    setRoleFeedback({
      type: 'ok',
      text: res.message ?? `Provisioned ${newName}.`,
    });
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

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(content);
      setParsedResult(null);
    };
    reader.readAsText(file);
  };

  const handleValidateCsv = async () => {
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetch(buildApiUrl('/api/imports/validate'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ kind: 'users', csvText }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as ParsedCsvResult<ParsedUserRow>;
          setParsedResult(json);
          return;
        }
      } catch {
        // Local validation fallback
      }
    }
    setParsedResult(parseUsersCsv(csvText));
  };

  const handleConfirmBulkImport = async () => {
    if (!parsedResult || parsedResult.validRows.length === 0 || importing) return;
    setImporting(true);
    const summary = await bulkImportUsers(parsedResult.validRows);
    setImporting(false);
    setRoleFeedback({
      type: summary.ok ? 'ok' : 'error',
      text: summary.ok
        ? summary.message ?? `Imported ${summary.importedCount} users.`
        : summary.error ?? 'Bulk import failed.',
    });
    if (summary.ok) {
      setIsBulkOpen(false);
      setParsedResult(null);
    }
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
            Provision students, faculty lecturers, and run validated CSV batch imports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => {
              setParsedResult(null);
              setIsBulkOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 text-xs font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bulk CSV Import</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => {
              setFormError(null);
              setIsModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add User</span>
          </motion.button>
        </div>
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
            <motion.button
              key={opt.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setRoleFilter(opt.id)}
              className={`min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                roleFilter === opt.id
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                  : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
              }`}
            >
              {opt.label}
            </motion.button>
          ))}
        </div>
      </div>

      {roleFeedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            roleFeedback.type === 'ok'
              ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#16A34A] dark:border-[#3B6824]/40 dark:bg-[#254117]/20 dark:text-[#3B6824]'
              : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#DC2626]'
          }`}
        >
          <span>{roleFeedback.text}</span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => setRoleFeedback(null)}
            aria-label="Dismiss notification"
            className="flex h-6 w-6 items-center justify-center rounded opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </motion.button>
        </div>
      )}

      {filteredUsers.length === 0 ? (
        <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-6 py-14 text-center dark:border-[#262626] dark:bg-[#141414]">
          <p className="text-sm font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
            No matching directory records found.
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            transition={SWISS_TAP_TRANSITION}
            onClick={() => {
              setSearch('');
              setRoleFilter('all');
            }}
            className="mt-3 min-h-[36px] rounded-lg border border-[#E5E5E5] px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
          >
            Reset Filters
          </motion.button>
        </div>
      ) : (
        <>
          {/* Mobile Directory Cards (< 768px) */}
          <SwissGrid className="space-y-3 md:hidden">
            {filteredUsers.map((u) => (
              <SwissItem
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
                    className="h-9 shrink-0 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium capitalize text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  >
                    <option value="student">Student</option>
                    <option value="lecturer">Lecturer</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </SwissItem>
            ))}
          </SwissGrid>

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
                        className="h-9 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium capitalize text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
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
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Provision Institutional User"
        subtitle="Create a student, lecturer, or administrator claim record"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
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
              required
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
              required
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
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => setIsModalOpen(false)}
              className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:opacity-90 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Create User
            </motion.button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk CSV User Import Modal */}
      <ModalDialog
        open={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        title="Bulk CSV User Import"
        subtitle="Validate columns (name, email, department) with row-level error reporting before provisioning"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-4 py-3 dark:border-[#262626] dark:bg-[#0A0A0A]">
            <div className="flex items-center gap-2 text-xs text-[#737373]">
              <FileSpreadsheet className="h-4 w-4" />
              <span>Upload CSV file or paste rows below</span>
            </div>
            <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose .csv</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label
              htmlFor="bulk-users-csv"
              className="mb-1.5 block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              CSV Content
            </label>
            <textarea
              id="bulk-users-csv"
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setParsedResult(null);
              }}
              className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 font-mono-tabular text-xs text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#0A0A0A] dark:text-[#FAFAFA]"
            />
          </div>

          {parsedResult && (
            <div className="space-y-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-4 dark:border-[#262626] dark:bg-[#0A0A0A]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                <span className="text-[#16A34A] dark:text-[#3B6824]">
                  {parsedResult.validRows.length} valid row
                  {parsedResult.validRows.length === 1 ? '' : 's'} ready to import
                </span>
                <span
                  className={
                    parsedResult.errors.length > 0 ? 'text-[#DC2626]' : 'text-[#737373]'
                  }
                >
                  {parsedResult.errors.length} validation error
                  {parsedResult.errors.length === 1 ? '' : 's'}
                </span>
              </div>

              {parsedResult.errors.length > 0 && (
                <ul className="max-h-36 space-y-1.5 overflow-y-auto border-t border-[#E5E5E5] pt-2 text-xs text-[#DC2626] dark:border-[#262626]">
                  {parsedResult.errors.map((err, idx) => (
                    <li key={`${err.rowNumber}-${idx}`} className="font-mono-tabular">
                      Row {err.rowNumber}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              onClick={() => void handleValidateCsv()}
              className="min-h-[40px] rounded-lg border border-[#E5E5E5] px-4 text-xs font-medium text-[#0A0A0A] dark:border-[#262626] dark:text-[#FAFAFA]"
            >
              Validate CSV
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={SWISS_TAP_TRANSITION}
              disabled={!parsedResult || parsedResult.validRows.length === 0 || importing}
              onClick={() => void handleConfirmBulkImport()}
              className="min-h-[40px] rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              {importing
                ? 'Importing...'
                : `Import ${parsedResult?.validRows.length ?? 0} Valid Users`}
            </motion.button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
