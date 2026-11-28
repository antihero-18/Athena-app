import React from 'react';

interface AthenaMarkProps {
  size?: 'sm' | 'md';
  className?: string;
}

export function AthenaMark({ size = 'md', className = '' }: AthenaMarkProps) {
  const isSm = size === 'sm';

  return (
    <div
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center rounded-lg border border-[#0A0A0A] bg-white text-[#0A0A0A] dark:border-[#FAFAFA] dark:bg-[#0A0A0A] dark:text-[#FAFAFA] ${
        isSm ? 'h-6 w-6' : 'h-8 w-8'
      } ${className}`}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className={isSm ? 'h-3 w-3' : 'h-4 w-4'}
      >
        <path
          d="M4.25 13L8 3L11.75 13M5.45 9.8H10.55"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      </svg>
      <span
        className={`absolute rounded-full bg-[#254117] ${
          isSm ? 'right-[2.5px] top-[2.5px] h-1 w-1' : 'right-1 top-1 h-1.5 w-1.5'
        }`}
      />
    </div>
  );
}
