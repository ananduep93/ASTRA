"use client";

/**
 * Admin buttons with instant feedback: while the server works, the button is disabled and says so
 * (no double clicks, no "did it register?" moment).
 *  - SubmitButton: a plain submit button.
 *  - ConfirmButton (default): asks first (destructive or important actions), then the same feedback.
 */
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingText = "Working…", ...props }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" {...props} disabled={pending || props.disabled} aria-busy={pending || undefined}>
      {pending ? pendingText : children}
    </button>
  );
}

export default function ConfirmButton({ message, children, pendingText = "Working…", ...props }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      {...props}
      disabled={pending || props.disabled}
      aria-busy={pending || undefined}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {pending ? pendingText : children}
    </button>
  );
}
