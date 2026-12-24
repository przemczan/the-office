import type { HeldCall } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { FoldedList } from "../folded-list.tsx";
import { MarkdownText } from "../markdown-text.tsx";
import { inputEntries, type InputEntry } from "./held-call-input.ts";
import { SubjectLink } from "./office-action-proposal.tsx";

/** The fact that is the exact command the call runs. */
const COMMAND = "Command";

/**
 * A held call in words: the action, what it does, the record it acts on, its facts and its input as
 * a labelled list, with the call as sent kept behind a collapsed disclosure (spec §2.4).
 */
export function HeldCallCard({ heldCall }: { readonly heldCall: HeldCall }): ReactNode {
  const { action, description, subject, input, callAsSent, facts } = heldCall;
  const entries = inputEntries(input, subject);
  return (
    <div className="held-call">
      <p className="held-call-action">{action}</p>
      {description && (
        <div className="held-call-description">
          <MarkdownText text={description} />
        </div>
      )}
      {subject && (
        <p className="proposal-note">
          On <SubjectLink subject={subject} />
        </p>
      )}
      {facts.length > 0 && (
        <dl className="held-call-facts">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt className="proposal-change-label">{label}</dt>
              <dd>{label === COMMAND ? <code>{value}</code> : value}</dd>
            </div>
          ))}
        </dl>
      )}
      {entries.length > 0 && <InputList entries={entries} />}
      <details className="held-call-raw">
        <summary>
          <Icon name="chevron-right" size={12} />
          Show the call as sent
        </summary>
        <pre>{JSON.stringify(callAsSent, null, 2)}</pre>
      </details>
    </div>
  );
}

function InputList({ entries }: { readonly entries: readonly InputEntry[] }): ReactNode {
  return (
    <FoldedList
      className="held-call-input"
      items={entries}
      keyOf={({ label }) => label}
      render={({ label, value }) => (
        <>
          {!/^\d+$/.test(label) && <span className="proposal-change-label">{label}</span>}
          {value.kind === "subject" && <SubjectLink subject={value.subject} />}
          {value.kind === "text" &&
            (value.long ? (
              <div className="held-call-block">
                <MarkdownText text={value.text} />
              </div>
            ) : (
              <span>{value.text}</span>
            ))}
          {value.kind === "list" && <InputList entries={value.entries} />}
        </>
      )}
    />
  );
}
