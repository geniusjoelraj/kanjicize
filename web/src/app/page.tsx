import { KanjicizeStudio } from "@/components/KanjicizeStudio";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-3 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-mono text-base font-bold text-[var(--accent)] sm:h-10 sm:w-10 sm:text-lg"
            >
              鬱
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
                Kanjicize
              </h1>
              <p className="truncate text-[11px] text-[var(--text-muted)] sm:text-xs">
                Real-time pixel Ascii convertor
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-4 sm:px-6 sm:py-6">
        <KanjicizeStudio />
      </main>
    </div>
  );
}
