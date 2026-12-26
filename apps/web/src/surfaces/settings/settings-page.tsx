import { Outlet, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SectionLayout, type MenuSection } from "../../shell/section-layout.tsx";
import "./settings.css";

/** Settings' sections, each a page of its own; later tasks add theirs here. */
const SECTIONS: readonly MenuSection[] = [
  { to: "/settings/pipelines", icon: "route", label: "Pipelines" },
  { to: "/settings/duties", icon: "briefcase", label: "Duties" },
  { to: "/settings/skills", icon: "sparkles", label: "Skills" },
  { to: "/settings/mcp-servers", icon: "plug", label: "MCP servers" },
  { to: "/settings/engines", icon: "cpu", label: "Engines" },
  { to: "/settings/files-spaces", icon: "hard-drive", label: "Files spaces" },
  { to: "/settings/tool-shelf", icon: "wrench", label: "Tool shelf" },
  { to: "/settings/users", icon: "users", label: "Users" },
  { to: "/settings/signing-in", icon: "log-in", label: "Signing in" },
  { to: "/settings/office-identity", icon: "fingerprint", label: "Office identity" },
  { to: "/settings/office-limits", icon: "gauge", label: "Office limits" },
  { to: "/settings/office-instructions", icon: "scroll-text", label: "Office instructions" },
  { to: "/settings/prompt-templates", icon: "file-text", label: "Prompt templates" },
  { to: "/settings/drop-reasons", icon: "tag", label: "Drop reasons" },
  { to: "/settings/telemetry", icon: "activity", label: "Telemetry" },
  { to: "/settings/updates", icon: "refresh-cw", label: "Updates" },
];

/** Settings (prototypes/app/settings.js): its sections beside the open one. */
export function SettingsPage(): ReactNode {
  // Under its own address the menu is the whole page, where the sections are folded to one at a time.
  const showingSection = useLocation({
    select: ({ pathname }) => pathname.replace(/\/$/, "") !== "/settings",
  });
  return (
    <SectionLayout
      label="Settings"
      sections={SECTIONS}
      look="side-column"
      showingOpen={showingSection}
      back={{ label: "Settings", to: "/settings" }}
    >
      <Outlet />
    </SectionLayout>
  );
}
