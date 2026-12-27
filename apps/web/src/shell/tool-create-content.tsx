import type {
  Project,
  ShelfToolCreateContent,
  ShelfToolQuestionContent,
  ShelfToolRequestContent,
} from "@the-office/contracts";
import type { ReactNode } from "react";
import { ProjectChip } from "./project-chip.tsx";
import { ToolTags } from "./tool-field-changes.tsx";
import { ToolMaterial } from "./tool-material.tsx";
import { ToolWorkChangeContent } from "./tool-work-change-content.tsx";
import { KIND_NAMES, PRIORITY_NAMES } from "./work/work-words.ts";
import "./tool-create-content.css";

type MadeContent = ShelfToolCreateContent | ShelfToolQuestionContent;

/**
 * What a tool asks first, whole: the Idea or Task it creates or the question it puts, as it would be
 * made, or the Task or Idea it changes, drops or starts.
 */
export function ToolCreateContent({
  toolId,
  content,
  projects,
}: {
  readonly toolId: string;
  readonly content: ShelfToolRequestContent;
  readonly projects: readonly Project[] | undefined;
}): ReactNode {
  if (content.record === "change" || content.record === "drop" || content.record === "start") {
    return <ToolWorkChangeContent toolId={toolId} content={content} projects={projects} />;
  }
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
  readonly content: MadeContent;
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
            <ToolTags tags={content.tags} />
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
function ToolsWords({ content }: { readonly content: MadeContent }): ReactNode {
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
        {material === "" && <p className="tool-create-note">It has no material.</p>}
      </>
    );
  }
  const [text, noText] =
    content.record === "task"
      ? [content.description, "It has no Description."]
      : [content.notes, "It has no notes."];
  return (
    <>
      <div className="tool-create-words" role="group" aria-label="The tool's words">
        <b dir="auto">{content.title}</b>
        {text !== "" && <p dir="auto">{text}</p>}
      </div>
      {text === "" && <p className="tool-create-note">{noText}</p>}
    </>
  );
}
