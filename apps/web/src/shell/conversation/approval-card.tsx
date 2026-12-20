import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { MarkdownText } from "../markdown-text.tsx";
import { ChangedFields } from "./changed-fields.tsx";
import { useTakeOver } from "./decision-drafts.tsx";
import { canBeDismissed, dismissedAnswer } from "./decision-form-words.ts";
import { HeldCallCard } from "./held-call-card.tsx";
import {
  AnswerRefused,
  AnsweringHints,
  askerName,
  ConsultationNote,
  DecisionDetail,
  FollowUpsHint,
  stillAnsweringHint,
  TAKE_IT_OVER_FIRST,
  useAnswering,
  type DecisionAnsweringProps,
} from "./decision-parts.tsx";

/**
 * The approval of a call past a Hard switch (spec §2.4): a card of its own, never a question of a
 * form. Each option, Allow once or Deny, is sent in one click, with no comment and no Ask me again;
 * so is Dismiss, where the user can close it unanswered, which starts no turn.
 */
export function ApprovalCard({
  decision,
  personName,
  answering,
  reachesAtTurnEnd = false,
  followUps,
}: DecisionAnsweringProps): ReactNode {
  const sending = useAnswering(decision);
  const { locked } = useTakeOver(decision);
  const asker = askerName(decision, personName);
  const waitHint =
    stillAnsweringHint(answering, asker) ?? (locked ? TAKE_IT_OVER_FIRST : undefined);
  const question = decision.questions[0];
  if (question?.kind !== "choice") return null;
  const recommended = question.recommendation.option;
  return (
    <>
      <div className="message-text decision-question">
        <MarkdownText text={question.question} />
      </div>
      {decision.heldCall && <HeldCallCard heldCall={decision.heldCall} />}
      {decision.fields && <ChangedFields fields={decision.fields} />}
      <DecisionDetail decision={decision} />
      <ConsultationNote decision={decision} />
      <p className="decision-recommendation">
        {asker} recommends “{question.options[recommended]}”:{" "}
        <MarkdownText text={question.recommendation.reason} inline />
      </p>
      <div className="decision-actions" role="group" aria-label="Options">
        {question.options.map((option, index) => (
          <Button
            key={option}
            variant={index === recommended ? "primary" : "secondary"}
            disabled={answering || locked || sending.isPending}
            title={waitHint}
            onClick={() =>
              sending.mutate({ kind: "submitted", answers: [{ kind: "option", option: index }] })
            }
          >
            {option}
          </Button>
        ))}
        {canBeDismissed(decision) && (
          // Starts no turn, so it doesn't wait for the asker to finish.
          <Button
            variant="secondary"
            iconLeft={<Icon name="circle-x" size={13} />}
            disabled={locked || sending.isPending}
            title={
              locked
                ? TAKE_IT_OVER_FIRST
                : `Closes it unanswered. ${asker} learns of it with your next message in the Thread.`
            }
            onClick={() => sending.mutate(dismissedAnswer(""))}
          >
            Dismiss
          </Button>
        )}
      </div>
      {sending.error && <AnswerRefused error={sending.error} />}
      <AnsweringHints
        personName={asker}
        answering={answering}
        reachesAtTurnEnd={reachesAtTurnEnd}
      />
      <FollowUpsHint decision={decision} personName={personName} followUps={followUps} />
    </>
  );
}
