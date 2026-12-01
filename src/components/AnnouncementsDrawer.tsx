import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, Plus, Send, X } from 'lucide-react';
import { useAcademic } from '../context/AcademicContext';
import { AnnouncementPriority, AnnouncementScope, Department } from '../types/academic';
import { triggerHaptic } from '../utils/haptics';
import { SWISS_EASE } from '../utils/metrics';
import {
  SWISS_TAP_TRANSITION,
  SWISS_TAP_WHILE_TAP,
  swissContainerVariants,
  swissItemVariants,
  useStableReducedMotion,
} from './SwissMotion';

interface AnnouncementsDrawerProps {
  open: boolean;
  onClose: () => void;
}

const DEPARTMENTS: Department[] = ['Computer Science', 'Economics', 'Engineering', 'Design'];

const OVERLAY_INITIAL = { opacity: 0 } as const;
const OVERLAY_ANIMATE = { opacity: 1 } as const;
const OVERLAY_EXIT = { opacity: 0 } as const;
const OVERLAY_TRANSITION = { duration: 0.3, ease: SWISS_EASE } as const;

const DRAWER_INITIAL = { x: '100%' } as const;
const DRAWER_ANIMATE = { x: 0 } as const;
const DRAWER_EXIT = { x: '100%' } as const;
const DRAWER_SPRING = { type: 'spring', stiffness: 380, damping: 34 } as const;
const DRAWER_REDUCED_INITIAL = { opacity: 0 } as const;
const DRAWER_REDUCED_ANIMATE = { opacity: 1 } as const;
const DRAWER_REDUCED_EXIT = { opacity: 0 } as const;
const DRAWER_REDUCED_TRANSITION = { duration: 0.01 } as const;

export function AnnouncementsDrawer({ open, onClose }: AnnouncementsDrawerProps) {
  const prefersReducedMotion = useStableReducedMotion();
  const {
    currentUser,
    users,
    courses,
    enrollments,
    announcements,
    readAnnouncementIds,
    postAnnouncement,
    markAnnouncementRead,
  } = useAcademic();

  const [filter, setFilter] = useState<'all' | 'unread' | 'urgent'>('all');
  const [showComposer, setShowComposer] = useState(false);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [scope, setScope] = useState<AnnouncementScope>('all');
  const [targetId, setTargetId] = useState('all');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const myCourseIds = useMemo(() => {
    if (!currentUser) return new Set<string>();
    if (currentUser.role === 'student') {
      return new Set(
        enrollments
          .filter((e) => e.studentId === currentUser.id && e.status === 'enrolled')
          .map((e) => e.courseId)
      );
    }
    if (currentUser.role === 'lecturer') {
      return new Set(courses.filter((c) => c.lecturerId === currentUser.id).map((c) => c.id));
    }
    return new Set(courses.map((c) => c.id));
  }, [currentUser, enrollments, courses]);

  const visibleAnnouncements = useMemo(() => {
    if (!currentUser) return [];
    return announcements.filter((a) => {
      if (currentUser.role === 'admin') return true;
      if (a.scope === 'all') return true;
      if (a.scope === 'department') return a.targetId === currentUser.department;
      if (a.scope === 'course') return myCourseIds.has(a.targetId);
      if (a.scope === 'direct') {
        return a.targetId === currentUser.id || a.authorId === currentUser.id;
      }
      return false;
    });
  }, [announcements, currentUser, myCourseIds]);

  const filteredAnnouncements = useMemo(() => {
    return visibleAnnouncements.filter((a) => {
      if (filter === 'unread') return !readAnnouncementIds.has(a.id);
      if (filter === 'urgent') return a.priority === 'urgent';
      return true;
    });
  }, [visibleAnnouncements, filter, readAnnouncementIds]);

  const lecturerCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => c.lecturerId === currentUser.id);
  }, [currentUser, courses]);

  const myStudents = useMemo(() => {
    if (!currentUser) return [];
    const stuIds = new Set(
      enrollments
        .filter((e) => myCourseIds.has(e.courseId) && e.status === 'enrolled')
        .map((e) => e.studentId)
    );
    return users.filter((u) => u.role === 'student' && (currentUser.role === 'admin' || stuIds.has(u.id)));
  }, [currentUser, enrollments, myCourseIds, users]);

  const canPublish = currentUser?.role === 'admin' || currentUser?.role === 'lecturer';

  const handleOpenComposer = () => {
    triggerHaptic('heavy');
    if (currentUser?.role === 'lecturer') {
      setScope('course');
      setTargetId(lecturerCourses[0]?.id ?? '');
    } else {
      setScope('all');
      setTargetId('all');
    }
    setFormError(null);
    setShowComposer(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    const res = await postAnnouncement({
      title,
      body,
      scope,
      targetId: scope === 'all' ? 'all' : targetId,
      priority,
    });
    setIsSubmitting(false);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not publish announcement.');
      return;
    }
    setTitle('');
    setBody('');
    setPriority('normal');
    setFormError(null);
    setShowComposer(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={OVERLAY_INITIAL}
          animate={OVERLAY_ANIMATE}
          exit={OVERLAY_EXIT}
          transition={OVERLAY_TRANSITION}
          className="fixed inset-0 z-[60] flex justify-end bg-black/40 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Announcements and Alerts Feed"
            initial={prefersReducedMotion ? DRAWER_REDUCED_INITIAL : DRAWER_INITIAL}
            animate={prefersReducedMotion ? DRAWER_REDUCED_ANIMATE : DRAWER_ANIMATE}
            exit={prefersReducedMotion ? DRAWER_REDUCED_EXIT : DRAWER_EXIT}
            transition={prefersReducedMotion ? DRAWER_REDUCED_TRANSITION : DRAWER_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col border-l border-[#E5E5E5] bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] dark:border-[#262626] dark:bg-[#141414]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4 dark:border-[#262626]">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-[#0A0A0A] dark:text-[#FAFAFA]" />
                <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Announcements &amp; Alerts
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {canPublish && !showComposer && (
                  <motion.button
                    type="button"
                    whileTap={SWISS_TAP_WHILE_TAP}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={handleOpenComposer}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3 text-xs font-medium text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Alert</span>
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={onClose}
                  aria-label="Close announcements"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] text-[#737373] hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#262626] dark:hover:border-[#FAFAFA] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-3 dark:border-[#262626]">
              <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1 dark:border-[#262626] dark:bg-[#0A0A0A]">
                {(['all', 'unread', 'urgent'] as const).map((tab) => (
                  <motion.button
                    key={tab}
                    type="button"
                    whileTap={SWISS_TAP_WHILE_TAP}
                    transition={SWISS_TAP_TRANSITION}
                    onClick={() => {
                      triggerHaptic('light');
                      setFilter(tab);
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      filter === tab
                        ? 'bg-[#0A0A0A] text-white dark:bg-[#FAFAFA] dark:text-[#0A0A0A]'
                        : 'text-[#737373] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    {tab}
                  </motion.button>
                ))}
              </div>
              <span className="font-mono-tabular text-xs text-[#737373]">
                {visibleAnnouncements.filter((a) => !readAnnouncementIds.has(a.id)).length} unread
              </span>
            </div>

            {/* Composer Form (Lecturer/Admin) */}
            {showComposer && canPublish && (
              <form
                onSubmit={handleSubmit}
                className="space-y-3 border-b border-[#E5E5E5] bg-[#FAFAFA] px-6 py-4 dark:border-[#262626] dark:bg-[#0A0A0A]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Compose Notice
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowComposer(false)}
                    className="h-8 px-2 text-xs text-[#737373] hover:underline"
                  >
                    Cancel
                  </button>
                </div>

                <div>
                  <label htmlFor="ann-title" className="sr-only">
                    Announcement Title
                  </label>
                  <input
                    id="ann-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Announcement title..."
                    className="h-10 w-full rounded-lg border border-[#E5E5E5] bg-white px-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div>
                  <label htmlFor="ann-body" className="sr-only">
                    Announcement Message
                  </label>
                  <textarea
                    id="ann-body"
                    rows={3}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Write details for students or faculty..."
                    className="w-full rounded-lg border border-[#E5E5E5] bg-white p-3 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:focus:border-[#FAFAFA]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ann-scope" className="sr-only">
                      Target Audience
                    </label>
                    <select
                      id="ann-scope"
                      value={scope === 'all' ? 'all' : `${scope}:${targetId}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === 'all') {
                          setScope('all');
                          setTargetId('all');
                        } else if (v.startsWith('department:')) {
                          setScope('department');
                          setTargetId(v.replace('department:', ''));
                        } else if (v.startsWith('course:')) {
                          setScope('course');
                          setTargetId(v.replace('course:', ''));
                        } else if (v.startsWith('direct:')) {
                          setScope('direct');
                          setTargetId(v.replace('direct:', ''));
                        }
                      }}
                      className="h-9 w-full rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                    >
                      {currentUser?.role === 'admin' && <option value="all">Campus-Wide</option>}
                      {currentUser?.role === 'admin' &&
                        DEPARTMENTS.map((d) => (
                          <option key={d} value={`department:${d}`}>
                            Dept: {d}
                          </option>
                        ))}
                      {(currentUser?.role === 'lecturer' ? lecturerCourses : courses).map((c) => (
                        <option key={c.id} value={`course:${c.id}`}>
                          Course: {c.code}
                        </option>
                      ))}
                      {myStudents.map((stu) => (
                        <option key={stu.id} value={`direct:${stu.id}`}>
                          Direct: {stu.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="ann-priority" className="sr-only">
                      Priority
                    </label>
                    <select
                      id="ann-priority"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                      className="h-9 w-full rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs text-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA]"
                    >
                      <option value="normal">Standard Notice</option>
                      <option value="urgent">Urgent Alert</option>
                    </select>
                  </div>
                </div>

                {formError && <p className="text-xs text-[#DC2626]">{formError}</p>}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] text-xs font-medium text-white disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{isSubmitting ? 'Publishing...' : 'Publish Notice'}</span>
                </button>
              </form>
            )}

            {/* Feed List */}
            <motion.div
              variants={prefersReducedMotion ? undefined : swissContainerVariants}
              initial={prefersReducedMotion ? false : 'hidden'}
              animate={prefersReducedMotion ? false : 'visible'}
              className="flex-1 space-y-3 overflow-y-auto p-6"
            >
              {filteredAnnouncements.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#737373]">
                  No announcements match the selected filter.
                </div>
              ) : (
                filteredAnnouncements.map((item) => {
                  const isRead = readAnnouncementIds.has(item.id);
                  const scopeLabel =
                    item.scope === 'all'
                      ? 'Campus-Wide'
                      : item.scope === 'department'
                      ? item.targetId
                      : item.scope === 'direct'
                      ? `Direct · ${users.find((u) => u.id === item.targetId)?.name ?? 'Student'}`
                      : courses.find((c) => c.id === item.targetId)?.code ?? 'Course';

                  return (
                    <motion.div
                      key={item.id}
                      variants={prefersReducedMotion ? undefined : swissItemVariants}
                      className={`rounded-lg border p-4 transition-colors ${
                        isRead
                          ? 'border-[#E5E5E5] bg-[#FAFAFA] opacity-75 dark:border-[#262626] dark:bg-[#0A0A0A]'
                          : 'border-[#0A0A0A]/30 bg-[#FAFAFA] dark:border-[#FAFAFA]/30 dark:bg-[#1A1A1A]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
                          <span className="font-mono-tabular font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {scopeLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.authorName}</span>
                          {item.priority === 'urgent' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#DC2626]">Urgent</span>
                            </>
                          )}
                        </div>

                        {!isRead && (
                          <motion.button
                            type="button"
                            whileTap={SWISS_TAP_WHILE_TAP}
                            transition={SWISS_TAP_TRANSITION}
                            onClick={() => {
                              triggerHaptic('light');
                              void markAnnouncementRead(item.id);
                            }}
                            title="Mark as read"
                            className="inline-flex h-8 min-w-[64px] items-center justify-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-[11px] font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262626] dark:bg-[#141414] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
                          >
                            <CheckCheck className="h-3 w-3" />
                            <span>Read</span>
                          </motion.button>
                        )}
                      </div>

                      <h3 className="mt-2 font-display text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#737373] dark:text-[#A3A3A3]">
                        {item.body}
                      </p>
                      <div className="mt-3 font-mono-tabular text-[11px] text-[#737373]">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </div>
                    </motion.div>
                  );
                })
              )}
            </motion.div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
