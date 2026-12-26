import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  NEW_EXPERIMENT_SUBJECT_ID,
  type OfficeActionProposalSubject,
  type Proposal,
} from "@the-office/contracts";
import type { ReactNode } from "react";
import { routineQueries } from "../../api/routines.ts";
import { ChangedFields } from "./changed-fields.tsx";

export type OfficeActionChange = Extract<Proposal["change"], { kind: "office-action" }>;

/** The record the Proposal changes, as a link to its page when its kind has one. */
export function SubjectLink({
  subject,
}: {
  readonly subject: OfficeActionProposalSubject;
}): ReactNode {
  const { kind, id, title } = subject;
  switch (kind) {
    case "task":
      return (
        <Link className="proposal-link" to="/tasks/$taskId" params={{ taskId: id }}>
          {title}
        </Link>
      );
    case "initiative":
      return (
        <Link
          className="proposal-link"
          to="/work/initiatives/$initiativeId"
          params={{ initiativeId: id }}
        >
          {title}
        </Link>
      );
    case "idea":
      return (
        <Link className="proposal-link" to="/work/ideas" search={{ idea: id }}>
          {title}
        </Link>
      );
    case "project":
      return (
        <Link className="proposal-link" to="/projects/$projectId" params={{ projectId: id }}>
          {title}
        </Link>
      );
    case "routine":
      return <RoutineLink routineId={id} title={title} />;
    case "experiment":
      // A new one has no page until the Proposal is applied.
      if (id === NEW_EXPERIMENT_SUBJECT_ID) return <span>{title}</span>;
      return (
        <Link
          className="proposal-link"
          to="/work/experiments/$experimentId"
          params={{ experimentId: id }}
        >
          {title}
        </Link>
      );
    default:
      return <span>{title}</span>;
  }
}

/** A Routine's page is under its Project, read from the Routine; its title alone until then, or once it is removed. */
function RoutineLink({
  routineId,
  title,
}: {
  readonly routineId: string;
  readonly title: string;
}): ReactNode {
  const { data: routine } = useQuery(routineQueries.one(routineId));
  if (!routine) return <span>{title}</span>;
  return (
    <Link
      className="proposal-link"
      to="/projects/$projectId/routines/$routineId"
      params={{ projectId: routine.projectId, routineId }}
    >
      {title}
    </Link>
  );
}

/** What an Office action's Proposal changes: its subject and each changed field. */
export function OfficeActionBody({ change }: { readonly change: OfficeActionChange }): ReactNode {
  return (
    <>
      <div className="proposal-foot">
        <span className="proposal-note">
          On <SubjectLink subject={change.subject} />
        </span>
      </div>
      <ChangedFields fields={change.fields} />
    </>
  );
}
