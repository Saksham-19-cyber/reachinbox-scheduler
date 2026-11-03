import clsx from "clsx";
import { ButtonHTMLAttributes, forwardRef } from "react";

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(
  function IconButton({ label, className, children, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        title={label}
        className={clsx(
          "inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900",
          "disabled:opacity-50",
          className
        )}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
