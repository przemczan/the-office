import type { Project, ShelfToolCreateContent } from "@the-office/contracts";
import type { ReactNode } from "react";
import { ProjectChip } from "./project-chip.tsx";
import { noTextWords } from "./tool-create-words.ts";
import { KIND_NAMES, PRIORITY_NAMES } from "./work/work-words.ts";
import "./tool-create-content.css";

/** The whole Idea or Task a tool asks to create, as it would be made. */
export function ToolCreateContent({
  content,
  projects,
}: {
  readonly content: ShelfToolCreateContent;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  return (
    <>
      <WhereItGoes content={content} projects={projects} />
      <ToolsWords content={content} />
    </>
  );
}

function WhereItGoes({
  content,
  projects,
}: {
  readonly content: ShelfToolCreateContent;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  return (
    <dl className="tool-create-facts">
      <dt>Project</dt>
      <dd>
        <ProjectChip projectId={content.projectId} projects={projects} />
      </dd>
      {content.record === "task" && (
        <>
          <dt>Kind</dt>
          <dd>{KIND_NAMES[content.kind]}</dd>
          <dt>Priority</dt>
          <dd>{PRIORITY_NAMES[content.priority]}</dd>
          <dt>Tags</dt>
          <dd>
            {content.tags.length === 0
              ? "None"
              : content.tags.map((tag, index) => (
                  <bdi key={`${index}-${tag}`} className="tool-create-tag">
                    {tag}
                  </bdi>
                ))}
          </dd>
          <dt>Comes to</dt>
          <dd>Backlog</dd>
        </>
      )}
    </dl>
  );
}

/**
 * The title and text as plain text in a frame of their own: they may come from the internet, so
 * nothing in them is drawn as a link, a picture or The Office's own words.
 */
function ToolsWords({ content }: { readonly content: ShelfToolCreateContent }): ReactNode {
  const text = content.record === "task" ? content.description : content.notes;
  return (
    <>
      <div className="tool-create-words" role="group" aria-label="The tool's words">
        <b dir="auto">{content.title}</b>
        {text !== "" && <p dir="auto">{text}</p>}
      </div>
      {text === "" && <p className="tool-create-note">{noTextWords(content)}</p>}
    </>
  );
}
