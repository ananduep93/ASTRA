"use client";

/** Admin navigation (marks the current page). Plain links, no data. */
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AdminNav({ items }) {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label="Admin">
      {items.map(([href, label]) => {
        const current = href === "/admin" ? path === "/admin" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
