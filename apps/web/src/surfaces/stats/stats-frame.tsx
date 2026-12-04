import type { ReactNode } from "react";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { STATS_SECTIONS } from "../../shell/surfaces.ts";
import { STATS_SUB, STATS_TITLE } from "./stats-words.ts";
import "./stats.css";

export type StatsSectionKey = (typeof STATS_SECTIONS)[number]["key"];

/**
 * Stats' page (spec 2.11, Place): its head, with the section's range picker at the right end of it
 * (it wraps under the words on a narrow page), then the section. The rail lists the sections; the
 * top bar's crumb names the one shown.
 */
export function StatsFrame({
  shown,
  picker,
  children,
}: {
  readonly shown: StatsSectionKey;
  /** The section's range picker, when it has one now. */
  readonly picker?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const section = STATS_SECTIONS.find(({ key }) => key === shown) ?? STATS_SECTIONS[0];
  usePageHeading({ title: STATS_TITLE, crumb: section.crumb });
  return (
    <div className="stats-page">
      <div className="stats-page-head">
        <div className="stats-page-words">
          <h2 className="stats-page-title">{STATS_TITLE}</h2>
          <p className="stats-page-sub">{STATS_SUB}</p>
        </div>
        {picker}
      </div>
      {children}
    </div>
  );
}
