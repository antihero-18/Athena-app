import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { SWISS_EASE } from '../utils/metrics';

interface ThemeToggleIconProps {
  darkMode: boolean;
  className?: string;
  strokeWidth?: number;
}

export function ThemeToggleIcon({
  darkMode,
  className = 'h-4 w-4',
  strokeWidth = 1.75,
}: ThemeToggleIconProps) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {darkMode ? (
        <motion.span
          key="sun"
          initial={{ opacity: 0, rotate: -40, scale: 0.72 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 40, scale: 0.72 }}
          transition={{ duration: 0.18, ease: SWISS_EASE }}
          className="inline-flex shrink-0 items-center justify-center"
        >
          <Sun className={className} strokeWidth={strokeWidth} />
        </motion.span>
      ) : (
        <motion.span
          key="moon"
          initial={{ opacity: 0, rotate: 40, scale: 0.72 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: -40, scale: 0.72 }}
          transition={{ duration: 0.18, ease: SWISS_EASE }}
          className="inline-flex shrink-0 items-center justify-center"
        >
          <Moon className={className} strokeWidth={strokeWidth} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}
