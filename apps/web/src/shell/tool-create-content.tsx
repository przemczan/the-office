import type { Project, ShelfToolRequestContent } from "@the-office/contracts";
import type { ReactNode } from "react";
import { ProjectChip } from "./project-chip.tsx";
import { noTextWords } from "./tool-create-words.ts";
import { ToolMaterial } from "./tool-material.tsx";
import { KIND_NAMES, PRIORITY_NAMES } from "./work/work-words.ts";
import "./tool-create-content.css";

/** The whole Idea or Task a tool asks to create, or question it asks to put, as it would be made. */
export function ToolCreateContent({
  content,
  projects,
}: {
  readonly content: ShelfToolRequestContent;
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
  readonly content: ShelfToolRequestContent;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  if (content.record === "question") {
    return (
      <dl className="tool-create-facts">
        <dt>Person</dt>
        <dd>{content.person.name}</dd>
      </dl>
    );
  }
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
 * The title and text, or the question and apart from it its material, as plain text in frames of
 * their own: they may come from the internet, so
 * nothing in them is drawn as a link, a picture or The Office's own words.
 */
function ToolsWords({ content }: { readonly content: ShelfToolRequestContent }): ReactNode {
  if (content.record === "question") {
    const { question, material } = content;
    return (
      <>
        <div className="tool-create-question" role="group" aria-label="The tool's words">
          <div className="tool-create-words">
            <p dir="auto">{question}</p>
          </div>
          {material !== "" && <ToolMaterial material={material} />}
        </div>
        {material === "" && <p className="tool-create-note">{noTextWords(content)}</p>}
      </>
    );
  }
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
