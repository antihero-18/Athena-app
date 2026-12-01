import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { SWISS_EASE } from '../utils/metrics';
import {
  SWISS_SPRING,
  SWISS_TAP_TRANSITION,
  SWISS_TAP_WHILE_TAP,
  useStableReducedMotion,
} from './SwissMotion';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  headerActions?: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const BACKDROP_INITIAL = { opacity: 0 } as const;
const BACKDROP_ANIMATE = { opacity: 1 } as const;
const BACKDROP_EXIT = { opacity: 0 } as const;
const BACKDROP_TRANSITION = { duration: 0.2, ease: SWISS_EASE } as const;
const BACKDROP_REDUCED_TRANSITION = { duration: 0.01, ease: SWISS_EASE } as const;

const DIALOG_INITIAL = { opacity: 0, y: 16, scale: 0.97 } as const;
const DIALOG_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;
const DIALOG_EXIT = { opacity: 0, y: 10, scale: 0.97 } as const;
const DIALOG_REDUCED_INITIAL = { opacity: 0 } as const;
const DIALOG_REDUCED_ANIMATE = { opacity: 1 } as const;
const DIALOG_REDUCED_EXIT = { opacity: 0 } as const;
const DIALOG_REDUCED_TRANSITION = { duration: 0.01 } as const;

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
  headerActions,
}: ModalDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useStableReducedMotion();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      if (container.contains(document.activeElement)) return;
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={BACKDROP_INITIAL}
          animate={BACKDROP_ANIMATE}
          exit={BACKDROP_EXIT}
          transition={prefersReducedMotion ? BACKDROP_REDUCED_TRANSITION : BACKDROP_TRANSITION}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-4 print:bg-white print:p-0"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={prefersReducedMotion ? DIALOG_REDUCED_INITIAL : DIALOG_INITIAL}
            animate={prefersReducedMotion ? DIALOG_REDUCED_ANIMATE : DIALOG_ANIMATE}
            exit={prefersReducedMotion ? DIALOG_REDUCED_EXIT : DIALOG_EXIT}
            transition={prefersReducedMotion ? DIALOG_REDUCED_TRANSITION : SWISS_SPRING}
            onClick={(e) => e.stopPropagation()}
            className={`max-h-[calc(100dvh-1.5rem)] w-full ${maxWidthClass} overflow-y-auto overscroll-contain rounded-lg border border-[#E5E5E5] bg-white p-4 shadow-2xl focus:outline-none sm:max-h-[90dvh] sm:p-6 dark:border-[#262626] dark:bg-[#141414] print:max-h-none print:border-0 print:shadow-none`}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E5E5] pb-4 dark:border-[#262626] print:hidden">
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="font-display text-lg font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]"
                >
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[#737373] dark:text-[#A3A3A3]">
                    {subtitle}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {headerActions}
                <motion.button
                  type="button"
                  whileTap={SWISS_TAP_WHILE_TAP}
                  transition={SWISS_TAP_TRANSITION}
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E5E5] text-[#737373] transition-colors hover:border-[#0A0A0A] hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262626] dark:hover:border-[#FAFAFA] dark:hover:text-[#FAFAFA] dark:focus-visible:outline-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            </div>
            <div className="mt-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
