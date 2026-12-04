"use client";

/** Admin navigation: the five everyday pages, the rest under "More". Marks the current page. */
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AdminNav({ items, more = [] }) {
  const path = usePathname();
  const isCurrent = (href) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <nav className="adm-nav" aria-label="Admin">
      {items.map(([href, label]) => (
        <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined}>
          {label}
        </Link>
      ))}
      {more.length > 0 && (
        <details className="adm-more">
          <summary aria-current={more.some(([h]) => isCurrent(h)) ? "page" : undefined}>More</summary>
          <div className="adm-more-menu">
            {more.map(([href, label]) => (
              <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </div>
        </details>
      )}
    </nav>
  );
}
