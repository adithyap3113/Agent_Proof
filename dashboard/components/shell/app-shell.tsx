"use client";
import {
  ChevronRight,
  FileCode2,
  GitCompare,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { cn } from "../../lib/cn";
import { Button, Sheet, SheetContent } from "../ui";
import { useTheme } from "./theme-provider";

const CommandPalette = dynamic(
  () => import("./command-palette").then((m) => m.CommandPalette),
  { ssr: false },
);

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/runs", label: "Runs", icon: Play },
  { href: "/suites", label: "Suites", icon: FileCode2 },
  { href: "/compare", label: "Compare", icon: GitCompare },
  { href: "/security", label: "Security", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function buildBreadcrumbs(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  const crumbs = [{ href: "/", label: "Overview" }];
  let acc = "";
  for (const part of parts) {
    acc += "/" + part;
    const matched = NAV_ITEMS.find((n) => n.href === acc);
    crumbs.push({
      href: acc,
      label: matched
        ? matched.label
        : part.charAt(0).toUpperCase() + part.slice(1),
    });
  }
  return crumbs;
}

function SidebarNav({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex flex-col gap-1 px-2 py-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? item.label : undefined}
            className={cn(
              "flex items-center gap-3 rounded-[var(--radius-md)] px-2.5 py-2 text-sm font-medium transition-colors duration-[var(--duration-fast)] no-underline",
              active
                ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "text-[var(--fg-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--fg-primary)]",
              collapsed && "justify-center px-0",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({
  children,
  demoMode = false,
}: {
  children: React.ReactNode;
  demoMode?: boolean;
}) {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const crumbs = buildBreadcrumbs(pathname);

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden md:flex sticky top-0 h-screen flex-col shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] transition-[width] duration-[var(--duration-normal)]",
          collapsed ? "w-16" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-[var(--border-default)] px-3",
            collapsed ? "justify-center" : "justify-between",
          )}
        >
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight text-[var(--fg-primary)] no-underline"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-solid)] text-xs font-bold text-[var(--accent-fg)]">
              AP
            </span>
            {!collapsed && <span className="text-sm">AgentProof</span>}
          </Link>
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
              className="h-7 w-7"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        {collapsed && (
          <div className="flex justify-center pt-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Expand sidebar"
              onClick={() => setCollapsed(false)}
              className="h-8 w-8"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto">
          <SidebarNav collapsed={collapsed} />
        </div>
        {!collapsed && (
          <div className="border-t border-[var(--border-default)] px-4 py-3 text-xs text-[var(--fg-muted)]">
            Eval &amp; Regression Gate
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" title="AgentProof" className="p-0">
          <SidebarNav
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[var(--z-sticky)] flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/90 px-4 md:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="md:hidden h-8 w-8"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </Button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0 truncate">
              {crumbs.map((c, idx) => (
                <React.Fragment key={c.href}>
                  {idx > 0 && (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]"
                      aria-hidden="true"
                    />
                  )}
                  <Link
                    href={c.href}
                    className={cn(
                      "truncate no-underline",
                      idx === crumbs.length - 1
                        ? "font-medium text-[var(--fg-primary)]"
                        : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]",
                    )}
                  >
                    {c.label}
                  </Link>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden sm:inline-flex text-[var(--fg-secondary)]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Search…</span>
              <kbd className="ml-1 rounded border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1 font-mono text-[10px] text-[var(--fg-muted)]">
                Ctrl+K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search"
              className="sm:hidden h-8 w-8"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              className="h-8 w-8"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            {demoMode ? (
              <Button
                size="sm"
                disabled
                title="Disabled in the read-only demo"
                className="h-8 text-xs"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New run</span>
              </Button>
            ) : (
              <Link
                href="/#start-eval"
                data-ui="true"
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-solid)] px-3 text-xs font-medium text-[var(--accent-fg)] no-underline hover:bg-[var(--accent-hover)] transition-colors duration-[var(--duration-fast)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New run</span>
              </Link>
            )}
          </div>
        </header>

        {demoMode && (
          <div
            role="note"
            className="border-b border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-2 text-xs text-[var(--fg-secondary)] md:px-8"
          >
            Read-only demo. These are recorded results from two scripted demo agents, not live evaluations. Source:{" "}
            <a
              href="https://github.com/adithyap3113/Agent_Proof"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[var(--accent-text)] underline"
            >
              github.com/adithyap3113/Agent_Proof
            </a>
          </div>
        )}

        <main
          id="main"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8"
        >
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
