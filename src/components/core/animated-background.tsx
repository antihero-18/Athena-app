import React, {
  Children,
  cloneElement,
  ReactElement,
  useEffect,
  useId,
  useState,
} from 'react';
import { AnimatePresence, motion, Transition } from 'framer-motion';

export type AnimatedBackgroundProps = {
  children:
    | ReactElement<{ 'data-id': string; [key: string]: unknown }>[]
    | ReactElement<{ 'data-id': string; [key: string]: unknown }>;
  defaultValue?: string;
  value?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  defaultValue,
  value,
  onValueChange,
  className,
  transition,
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    defaultValue ?? null
  );
  const uniqueId = useId();

  const activeId = value !== undefined ? value : internalActiveId;

  const handleSetActiveId = (id: string | null) => {
    if (value === undefined) {
      setInternalActiveId(id);
    }
    onValueChange?.(id);
  };

  useEffect(() => {
    if (defaultValue !== undefined) {
      setInternalActiveId(defaultValue);
    }
  }, [defaultValue]);

  return (
    <>
      {Children.map(children, (child, index) => {
        if (!React.isValidElement(child)) return child;

        const id = String(child.props['data-id'] ?? index);
        const isChecked = activeId === id;

        const existingOnClick = child.props.onClick as
          | ((e: React.MouseEvent<HTMLElement>) => void)
          | undefined;
        const existingOnMouseEnter = child.props.onMouseEnter as
          | ((e: React.MouseEvent<HTMLElement>) => void)
          | undefined;
        const existingOnMouseLeave = child.props.onMouseLeave as
          | ((e: React.MouseEvent<HTMLElement>) => void)
          | undefined;

        const interactionProps = enableHover
          ? {
              onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
                existingOnMouseEnter?.(e);
                handleSetActiveId(id);
              },
              onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
                existingOnMouseLeave?.(e);
                handleSetActiveId(defaultValue ?? null);
              },
            }
          : {};

        const childClassName =
          typeof child.props.className === 'string' ? child.props.className : '';

        return cloneElement(
          child,
          {
            className: childClassName.includes('relative')
              ? childClassName
              : `relative ${childClassName}`,
            'data-checked': isChecked ? 'true' : 'false',
            onClick: (e: React.MouseEvent<HTMLElement>) => {
              handleSetActiveId(id);
              existingOnClick?.(e);
            },
            ...interactionProps,
          },
          <>
            <AnimatePresence initial={false}>
              {isChecked && (
                <motion.div
                  layoutId={`background-${uniqueId}`}
                  className={
                    className
                      ? `pointer-events-none absolute inset-0 ${className}`
                      : 'pointer-events-none absolute inset-0'
                  }
                  transition={transition}
                  initial={{ opacity: defaultValue ? 1 : 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                />
              )}
            </AnimatePresence>
            <div className="relative z-10 flex h-full w-full items-center justify-center">
              {child.props.children as React.ReactNode}
            </div>
          </>
        );
      })}
    </>
  );
}
