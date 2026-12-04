import { Outlet, useMatchRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { WORK_SECTIONS } from "../../shell/surfaces.ts";
import "./work.css";

/**
 * Work (prototypes/app/work.js): the Tasks by state on one board for the Projects the Project
 * filter shows, Ideas, Initiatives, and the archived Tasks and Initiatives. Its sections are listed
 * under Work in the rail, and on a phone in the section sheet.
 */
export function WorkPage(): ReactNode {
  const matchRoute = useMatchRoute();
  const shown =
    WORK_SECTIONS.find(({ to }) => to !== "/work" && matchRoute({ to }) !== false) ??
    WORK_SECTIONS[0];
  usePageHeading({ title: "Work", crumb: shown.crumb });
  return (
    <div className="work-page">
      <Outlet />
    </div>
  );
}
