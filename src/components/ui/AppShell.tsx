"use client";

import { useTablet } from "@/hooks/useTablet";
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { bx } from "@/lib/utils";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { Wordmark } from "@/components/landing/Wordmark";

export interface AppShellProps {
  initialCollapsed?: boolean;
  /** Show the icon rail regardless of the user's saved preference (e.g. the form builder). Not persisted. */
  forceCollapsed?: boolean;
  /** Focus view (e.g. a form's own pages): no docked sidebar; the menu button opens it as an overlay drawer at every width. */
  hideSidebar?: boolean;
  sidebar: (collapsed: boolean) => React.ReactNode;
  topBar: (toggleCollapsed: () => void, toggleMobile?: () => void) => React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** From 1024px the page gets the whole area, with no padding or width cap: for an editor with its own panels (the form builder). */
  flush?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

// Composes Sidebar + TopBar + a content region. Geometry derived from the V2 wireframe:
// TopBar full-bleed (height 52px), Sidebar left-docked (width 220px / 64px rail).
// Content pane owns the app's page width in this one place: 16/24/32px horizontal padding
// at <768/768-1279/>=1280px, 24/32px top padding below/above 768px, 64px bottom padding so
// the last element never sits flush against the viewport, capped at 2400px (3600px from a 2560px
// screen) and centred beyond that: a laptop, a 1920 monitor, a 2K screen and a curved ultrawide all
// fill their width (a table shows every column) with only the padding at the sides.
// Pages render straight into this — no per-page max-w/mx-auto wrapper.
// Collapse state follows the existing sidebar_collapsed cookie pattern.
// Supports mobile off-canvas drawer with focus trap and backdrop.
export function AppShell({
  initialCollapsed = false,
  forceCollapsed = false,
  hideSidebar = false,
  sidebar,
  topBar,
  children,
  className,
  contentClassName,
  flush = false,
  mobileOpen: controlledMobileOpen,
  onMobileClose,
}: AppShellProps) {
  const [preferCollapsed, setCollapsed] = useState(initialCollapsed);
  // Where the rail is forced (the builder) the menu button still has to work: it opens the full sidebar for
  // as long as the user wants it, without touching the saved preference.
  const [forceExpanded, setForceExpanded] = useState(false);
  // On a tablet (768-1023px) the full sidebar would take about 29% of the screen, so it starts as the icon rail. The menu button
  // opens it for as long as the person wants, without touching their saved desktop preference (QA A3-008).
  const tablet = useTablet();
  const [tabletExpanded, setTabletExpanded] = useState(false);
  const collapsed = forceCollapsed ? !forceExpanded : tablet ? !tabletExpanded : preferCollapsed;
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);
  const mobileOpen = controlledMobileOpen ?? internalMobileOpen;
  const handleMobileClose = onMobileClose ?? (() => setInternalMobileOpen(false));

  const drawerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(mobileOpen, handleMobileClose, drawerRef);

  // Written as an effect, not inline in the toggle handler, so the mutation isn't reachable
  // from the render-prop calls below (topBar/sidebar run during render) — the compiler's
  // immutability check otherwise flags document.cookie as a render-time side effect.
  useEffect(() => {
    document.cookie = `sidebar_collapsed=${preferCollapsed}; path=/; max-age=31536000; SameSite=Lax`;
  }, [preferCollapsed]);

  const toggleMobile = () => {
    if (controlledMobileOpen === undefined) {
      setInternalMobileOpen((prev) => !prev);
    }
  };
  const toggleCollapsed = () =>
    hideSidebar
      ? toggleMobile()
      : forceCollapsed
        ? setForceExpanded((prev) => !prev)
        : tablet
          ? setTabletExpanded((prev) => !prev)
          : setCollapsed((prev) => !prev);

  return (
    <div className={bx("flex flex-col min-h-screen", className)}>
      {/* First focusable control on every app page: a keyboard user skips the top bar and the sidebar. Hidden until focused. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-60 focus:rounded-md focus:bg-(--surface-card) focus:px-4 focus:py-2 focus:bg-body-sm focus:font-semibold focus:text-(--text-primary) focus:shadow-(--shadow-md) focus:outline-2 focus:outline-(--border-focus)"
      >
        Skip to main content
      </a>
      <div className="sticky top-0 z-20">{topBar(toggleCollapsed, toggleMobile)}</div>

      {/* Off-canvas mobile drawer */}
      {mobileOpen && (
        <div
          role="presentation"
          className={bx("fixed inset-0 z-40 bg-black/40 animate-fade-in", !hideSidebar && "md:hidden")}
          onClick={handleMobileClose}
        >
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="absolute left-0 top-0 bottom-0 w-64 max-w-[85vw] bg-(--surface-card) shadow-(--shadow-lg) z-50 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-2 border-b border-(--border-default)">
              <Wordmark height={32} />
              <button
                type="button"
                onClick={handleMobileClose}
                aria-label="Close navigation menu"
                className="bg-btn bg-btn-ghost bg-btn-icon"
              >
                <X size={18} className="bg-icon" />
              </button>
            </div>
            {/* Following any link closes the drawer; the shell stays mounted across navigations. */}
            <div
              className="flex flex-1 flex-col overflow-y-auto [&>nav]:w-full [&>nav]:flex-1"
              onClick={(e) => (e.target as HTMLElement).closest("a") && handleMobileClose()}
            >
              {sidebar(false)}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1">
        {/* The page itself scrolls (native, edge-flush scrollbar); the sidebar is pinned to the
            viewport with position:fixed inside a same-width spacer. `sticky` only
            holds while the row is as tall as the scrollable area — any page whose scroll extent
            outruns the row would carry the sidebar up with it.
            overflow-y-auto is a safety net for a viewport too short for every nav item, not the
            primary scroll mechanism. bg-topbar is 52px and .bg-sidenav 220px / .bg-sidenav-rail
            64px (beginso-ui.css §12) — keep the spacer widths in step with those. */}
        {!hideSidebar && (
          <aside className={bx("hidden md:block shrink-0", collapsed ? "w-16" : "w-55")}>
            <div className="fixed top-13 bottom-0 flex overflow-y-auto">{sidebar(collapsed)}</div>
          </aside>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className={bx(
            // A flex item's
            // default min-width is `auto`, not 0, so without min-w-0 this column refuses to shrink below its
            // widest child's intrinsic width. Any page with a wide inner table (Roles matrix,
            // Audit log, any `.bg-table-wrap`) then grows the *entire page* past the viewport instead
            // of scrolling inside its own `overflow-x: auto` wrapper. Fixed once here (every page
            // routes through this single `<main>`), not per page.
            "flex-1 min-w-0 flex flex-col gap-4 w-full mx-auto",
            "px-4 pt-4 pb-16 md:px-6 md:pt-5 focus:outline-none",
            flush ? "lg:gap-0 lg:p-0" : "max-w-[2400px] min-[160rem]:max-w-[3600px] xl:px-8",
            contentClassName
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}


