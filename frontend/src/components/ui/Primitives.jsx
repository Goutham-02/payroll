import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/apiClient';

const actionClass =
  'inline-flex min-h-[38px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors';
const primaryClass =
  'bg-google-blue text-google-onBlue hover:bg-google-blueHover shadow-sm disabled:opacity-50';

export function ActionLink({ className, ...props }) {
  return <Link className={cn(actionClass, primaryClass, className)} {...props} />;
}

export function Button({ variant = 'primary', className, children, ...props }) {
  const styles = {
    primary: primaryClass,
    secondary:
      'bg-google-surface text-google-text border border-google-border hover:bg-google-surfaceAlt disabled:opacity-50',
    ghost: 'bg-transparent text-google-textMuted hover:bg-google-surfaceAlt',
    danger: 'bg-[#d93025] text-white hover:opacity-90 disabled:opacity-50',
  };

  return (
    <button className={cn(actionClass, styles[variant], className)} {...props}>
      {children}
    </button>
  );
}

export function Card({ className, children }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-google-border bg-google-surface shadow-card',
        className,
      )}
    >
      {children}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-lg border border-google-border bg-google-surface px-3 py-2 text-sm text-google-text placeholder:text-google-textMuted focus:border-google-blue focus:outline-none',
        className,
      )}
      {...props}
    />
  );
});

export function StatusPill({ tone = 'neutral', children }) {
  const tones = {
    neutral: 'bg-google-surfaceAlt text-google-textMuted',
    blue: 'bg-google-blueSoft text-google-blueText',
    green: 'bg-google-greenSoft text-google-green',
    amber: 'bg-google-amberSoft text-google-amber',
    red: 'bg-google-redSoft text-google-red',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
