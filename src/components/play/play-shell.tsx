import Link from "next/link";

import { cn } from "@/lib/utils";

export const MODES = [
  { href: "/learn", name: "Learn" },
  { href: "/arcade", name: "Arcade" },
  { href: "/daily", name: "Daily" },
  { href: "/desk", name: "Trading desk" },
] as const;

export function PlayShell({
  current,
  isWide = false,
  children,
}: {
  current?: (typeof MODES)[number]["href"];
  /** The desk needs more room than the game modes. */
  isWide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-1 flex-col px-4 sm:px-6",
        isWide ? "max-w-7xl" : "max-w-4xl"
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 sm:py-5">
        <Link
          href="/"
          className="py-2 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          GridBalance
        </Link>
        <nav aria-label="Modes">
          <ul className="-mx-2 flex flex-wrap">
            {MODES.map((mode) => (
              <li key={mode.href}>
                <Link
                  href={mode.href}
                  aria-current={mode.href === current ? "page" : undefined}
                  className="block px-2 py-2.5 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary sm:px-3"
                >
                  {mode.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="flex flex-1 flex-col pb-12">{children}</main>
    </div>
  );
}
