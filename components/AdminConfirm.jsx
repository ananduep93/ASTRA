"use client";

/** A submit button that asks first (destructive or important actions). */
export default function ConfirmButton({ message, children, ...props }) {
  return (
    <button
      type="submit"
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
