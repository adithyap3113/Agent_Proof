"use client";
import { Command } from "cmdk";
import {
  FileCode2,
  GitCompare,
  LayoutDashboard,
  Moon,
  Play,
  Search,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useTheme } from "./theme-provider";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { theme, toggle } = useTheme();

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center bg-black/60 pt-[15vh] px-4 backdrop-blur-xs"
      onClick={() => onOpenChange(false)}
    >
      <div
        role="dialog"
        aria-label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="Global command menu">
          <div className="flex items-center gap-2 border-b border-[var(--border-default)] px-3.5 py-2.5">
            <Search className="h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />
            <Command.Input
              autoFocus
              placeholder="Jump to page or action…"
              className="w-full border-0 bg-transparent text-sm text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:outline-none"
            />
            <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fg-muted)]">
              ESC
            </kbd>
          </div>
          <Command.List className="max-h-72 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-xs text-[var(--fg-muted)]">
              No matching commands.
            </Command.Empty>
            <Command.Group
              heading="Navigation"
              className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
            >
              {[
                { href: "/", label: "Overview", icon: LayoutDashboard },
                { href: "/runs", label: "Runs", icon: Play },
                { href: "/suites", label: "Suites", icon: FileCode2 },
                { href: "/compare", label: "Compare", icon: GitCompare },
                { href: "/security", label: "Security", icon: ShieldCheck },
                { href: "/settings", label: "Settings", icon: Settings },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.href}
                    value={item.label}
                    onSelect={() => go(item.href)}
                    className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm text-[var(--fg-primary)] cursor-pointer aria-selected:bg-[var(--bg-elevated)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>
            <Command.Group
              heading="Actions"
              className="mt-1 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
            >
              <Command.Item
                value="Toggle theme"
                onSelect={() => {
                  toggle();
                  onOpenChange(false);
                }}
                className="flex items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm text-[var(--fg-primary)] cursor-pointer aria-selected:bg-[var(--bg-elevated)]"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
                )}
                <span>Switch to {theme === "dark" ? "light" : "dark"} mode</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
