import { useQuery } from "@tanstack/react-query";
import type { NewIdea } from "@the-office/contracts";
import { Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries } from "../../api/projects.ts";
import { MentionField } from "../mentions/mention-field.tsx";
import type { Mentions } from "../mentions/mention-picker.tsx";
import { ProjectPicker, useProjectPicks } from "../project-picker.tsx";

/**
 * An Idea's title, notes and Project, as captured and as edited. `mentions` comes from `useMentions`
 * on the notes, so the caller saves `mentions.linked(draft.notes)`.
 */
export function IdeaFields({
  draft,
  onChange,
  mentions,
}: {
  readonly draft: NewIdea;
  readonly onChange: (draft: NewIdea) => void;
  readonly mentions: Mentions;
}): ReactNode {
  const projects = useQuery(projectQueries.list());
  // Where the fields open is the starting Project, the first quick pick after Office-wide.
  const [startingProjectId] = useState(draft.projectId);
  const picks = useProjectPicks({ offered: projects.data, startingProjectId, officeWide: true });
  return (
    <>
      <Input
        label="Idea"
        placeholder="Show battery level on the device list"
        value={draft.title}
        onChange={(event) => onChange({ ...draft, title: event.target.value })}
        autoFocus
      />
      <MentionField
        label="Notes"
        hint="Optional. Type @ to mention a Task, Initiative, Decision or Idea."
        rows={3}
        value={draft.notes}
        onChange={(notes) => onChange({ ...draft, notes })}
        mentions={mentions}
      />
      <ProjectPicker
        label="Where"
        picks={picks}
        value={draft.projectId}
        onChange={(projectId) => onChange({ ...draft, projectId })}
      />
    </>
  );
}
