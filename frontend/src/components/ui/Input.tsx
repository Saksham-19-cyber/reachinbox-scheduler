import clsx from "clsx";
import { forwardRef, InputHTMLAttributes, ReactNode } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, className, ...rest }, ref) {
  return (
    <div className="relative">
      {icon && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400">{icon}</span>}
      <input
        ref={ref}
        className={clsx(
          "h-10 w-full rounded-lg border border-ink-200 bg-ink-50 px-3 text-sm text-ink-900 placeholder:text-ink-400",
          "focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20",
          icon && "pl-9",
          className
        )}
        {...rest}
      />
    </div>
  );
});

/** Inline "Label  value" row used throughout the compose form. */
export function FieldRow({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex items-center gap-4 border-b border-ink-100 py-2.5", className)}>
      <span className="w-16 shrink-0 text-sm text-ink-500">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
