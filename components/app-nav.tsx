"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
}

export function AppNav({ showOutbox }: { showOutbox: boolean }) {
  const pathname = usePathname() || "/app";
  const items: NavItem[] = [
    { href: "/app", label: "Dashboard", exact: true },
    { href: "/app/deadlines", label: "Deadlines" },
    { href: "/app/family", label: "Family" },
    { href: "/app/billing", label: "Billing" },
    { href: "/app/settings", label: "Settings" },
  ];
  if (showOutbox) {
    items.push({ href: "/app/outbox", label: "Outbox" });
  }

  return (
    <nav className="app-nav" aria-label="Primary">
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
