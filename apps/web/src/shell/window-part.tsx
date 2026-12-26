import { Field, Switch } from "@the-office/ui";
import type { ReactNode } from "react";
import { TagsInput } from "./work/tags-input.tsx";
import "./window-part.css";

/** A part of a large window: its heading and note on the left, its fields on the right. */
export function WindowPart({
  name,
  note,
  children,
}: {
  readonly name: string;
  readonly note: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className="window-part" aria-label={name}>
      <div className="window-part-heading">
        <h3>{name}</h3>
        <p className="window-part-note">{note}</p>
      </div>
      <div className="window-part-fields">{children}</div>
    </section>
  );
}

/** A choice's name over the line saying what it does. */
export function ChoiceWords({
  name,
  line,
}: {
  readonly name: string;
  readonly line: string;
}): ReactNode {
  return (
    <span className="window-part-choice">
      <strong>{name}</strong>
      <span className="window-part-note">{line}</span>
    </span>
  );
}

export function SwitchChoice({
  name,
  line,
  on,
  onChange,
}: {
  readonly name: string;
  readonly line: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}): ReactNode {
  return (
    <div className="window-part-switch" role="group" aria-label={name}>
      <Switch checked={on} onChange={onChange} />
      <ChoiceWords name={name} line={line} />
    </div>
  );
}

/** A list of paths, or of other words kept as they are typed. */
export function PathsField({
  label,
  hint,
  error,
  addLabel,
  paths,
  suggestions = [],
  onChange,
}: {
  readonly label: string;
  readonly hint: string;
  readonly error?: string | undefined;
  readonly addLabel: string;
  readonly paths: readonly string[];
  readonly suggestions?: readonly string[];
  readonly onChange: (paths: string[]) => void;
}): ReactNode {
  return (
    <Field label={label} hint={hint} {...(error !== undefined && { error })}>
      <div className="window-part-paths">
        <TagsInput
          label={label}
          addLabel={addLabel}
          tags={paths}
          suggestions={suggestions}
          kept={(path) => path.trim()}
          onChange={(changed) => onChange([...changed])}
        />
      </div>
    </Field>
  );
}
