import Link from "next/link";
import { Github } from "lucide-react";

const FOOTER_LINKS = [
  { href: "/projects", label: "Projects" },
  { href: "/new", label: "Import repo" },
  { href: "/#why-kertex", label: "Why Kertex?" },
  { href: "/#break-it-demo", label: "Demo" },
  { href: "/settings/tokens", label: "Tokens" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
] as const;

export function AppFooter() {
  return (
    <footer className="relative mt-16 overflow-hidden border-t border-border bg-bg">
      {/* Top link row — calm, minimal, single row on desktop */}
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 pt-8 pb-6 md:px-6 md:pt-10 md:pb-8">
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {FOOTER_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-xs font-medium text-fg-muted transition-colors duration-150 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <span className="hidden text-xs text-fg-muted sm:inline">
            First project free · GitHub login for more
          </span>
          <a
            href="https://github.com/vaibhavkumar955584-hub/kertex"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Kertex on GitHub"
            className="inline-flex h-8 w-8 items-center justify-center rounded text-fg-muted transition-colors duration-150 hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Github className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Oversized cropped monochrome wordmark — adapts automatically to light & dark themes */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none overflow-hidden px-2 md:px-6"
      >
        <div className="mx-auto max-w-[1200px] translate-y-[18%] text-center leading-[0.82]">
          <span className="block bg-gradient-to-b from-fg via-fg/55 to-bg bg-clip-text text-[clamp(4.5rem,18vw,15rem)] font-semibold tracking-[-0.045em] text-transparent">
            Kertex
          </span>
        </div>
      </div>
    </footer>
  );
}
