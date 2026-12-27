import type { ShelfToolChangedFields } from "@the-office/contracts";
import type { ReactNode } from "react";
import { PRIORITY_NAMES } from "./work/work-words.ts";
import "./tool-create-content.css";
import "./tool-field-changes.css";

interface FieldChange {
  readonly name: string;
  readonly from: ReactNode;
  readonly to: ReactNode;
}

/**
 * Each field a tool changes of a Task or an Idea, before beside after, or under each other where
 * narrow. Its texts are plain, as they may come from the internet.
 */
export function ToolFieldChanges({
  change,
  before,
  after,
}: {
  readonly change: ShelfToolChangedFields;
  /** What the two columns are called. */
  readonly before: string;
  readonly after: string;
}): ReactNode {
  return (
    <div className="tool-field-changes">
      <div className="tool-field-changes-head" aria-hidden="true">
        <span />
        <span>{before}</span>
        <span>{after}</span>
      </div>
      {fieldChanges(change).map(({ name, from, to }) => (
        <div key={name} className="tool-field-change" role="group" aria-label={name}>
          <span className="tool-field-change-name">{name}</span>
          <div className="tool-field-change-before">
            <small>{before}</small>
            {from}
          </div>
          <div className="tool-field-change-after">
            <small>{after}</small>
            {to}
          </div>
        </div>
      ))}
    </div>
  );
}

function fieldChanges({
  title,
  description,
  notes,
  priority,
  tags,
}: ShelfToolChangedFields): readonly FieldChange[] {
  return [
    ...field("Title", title, plainText),
    ...field("Description", description, plainText),
    ...field("Notes", notes, plainText),
    ...field("Priority", priority, (value) => PRIORITY_NAMES[value]),
    ...field("Tags", tags, (value) => <ToolTags tags={value} />),
  ];
}

function field<Value>(
  name: string,
  changed: { readonly from: Value; readonly to: Value } | undefined,
  shown: (value: Value) => ReactNode,
): readonly FieldChange[] {
  return changed ? [{ name, from: shown(changed.from), to: shown(changed.to) }] : [];
}

function plainText(text: string): ReactNode {
  return text === "" ? (
    <span className="tool-field-change-none">Empty</span>
  ) : (
    <p dir="auto">{text}</p>
  );
}

export function ToolTags({ tags }: { readonly tags: readonly string[] }): ReactNode {
  if (tags.length === 0) return "None";
  return tags.map((tag, index) => (
    <bdi key={`${index}-${tag}`} className="tool-create-tag">
      {tag}
    </bdi>
  ));
}
