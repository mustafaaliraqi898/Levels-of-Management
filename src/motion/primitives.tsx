import React from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import {
  accordionVariants,
  dropdownVariants,
  EASE_OUT_EXPO,
  modalBackdropVariants,
  modalContentVariants,
  staggerItemVariants,
} from './tokens';

interface MotionModalProps {
  children: React.ReactNode;
  backdropClassName?: string;
  panelClassName?: string;
  onBackdropClick?: () => void;
  role?: string;
  ariaModal?: boolean;
  ariaLabelledBy?: string;
  dir?: 'rtl' | 'ltr';
  isPrintModal?: boolean;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  children,
  backdropClassName = 'fixed inset-0 z-50 flex items-center justify-center bg-[#111C2A]/70 dark:bg-black/75 backdrop-blur-xs p-4',
  panelClassName = 'w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#1C2939] border border-[#DCE3ED] dark:border-[#2D3B4D] rounded-[16px] shadow-2xl',
  onBackdropClick,
  role = 'dialog',
  ariaModal = true,
  ariaLabelledBy,
  dir = 'rtl',
  isPrintModal = false,
}) => {
  return (
    <motion.div
      variants={modalBackdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      dir={dir}
      onClick={onBackdropClick}
      className={`${backdropClassName}${isPrintModal ? ' print:opacity-100!' : ''}`}
      role={onBackdropClick ? 'presentation' : undefined}
    >
      <motion.div
        variants={modalContentVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        role={role}
        aria-modal={ariaModal}
        aria-labelledby={ariaLabelledBy}
        onClick={(e) => e.stopPropagation()}
        className={`${panelClassName}${isPrintModal ? ' print:transform-none! print:opacity-100!' : ''}`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};

interface MotionDropdownProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
}

export const MotionDropdown: React.FC<MotionDropdownProps> = ({
  children,
  className = '',
  ...rest
}) => {
  return (
    <motion.div
      variants={dropdownVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface MotionAccordionProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
}

export const MotionAccordion: React.FC<MotionAccordionProps> = ({
  children,
  className = '',
  ...rest
}) => {
  return (
    <motion.div
      variants={accordionVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={`overflow-hidden ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface MotionCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  hoverLift?: boolean;
}

export const MotionCard: React.FC<MotionCardProps> = ({
  children,
  hoverLift = true,
  className = '',
  ...rest
}) => {
  return (
    <motion.div
      variants={staggerItemVariants}
      whileHover={hoverLift ? { y: -3 } : undefined}
      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface MotionButtonProps extends HTMLMotionProps<'button'> {
  children: React.ReactNode;
  subtleHover?: boolean;
}

export const MotionButton = React.forwardRef<HTMLButtonElement, MotionButtonProps>(
  ({ children, disabled, subtleHover = false, className = '', ...rest }, ref) => {
    return (
      <motion.button
        ref={ref}
        disabled={disabled}
        whileHover={disabled || !subtleHover ? undefined : { y: -1 }}
        whileTap={disabled ? undefined : { scale: 0.97 }}
        transition={{ duration: 0.12, ease: EASE_OUT_EXPO }}
        className={className}
        {...rest}
      >
        {children}
      </motion.button>
    );
  }
);

MotionButton.displayName = 'MotionButton';
