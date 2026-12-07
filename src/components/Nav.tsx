"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Fichiers", match: (p: string) => p === "/" },
  { href: "/mocks", label: "Routes", match: (p: string) => p.startsWith("/mocks") },
  { href: "/sauvegarde", label: "Sauvegarde", match: (p: string) => p.startsWith("/sauvegarde") },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="nav" aria-label="Navigation principale">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match(pathname) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
