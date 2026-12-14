import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Thread } from "@the-office/contracts";
import { Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { allowChanges, switchChangesOff, threadQueries } from "../../api/conversations.ts";
import { RefusalAlert } from "../refusal-alert.tsx";

/**
 * Allow changes in a Caretaker Thread (spec §2.4.1): off, the Thread only reads and offers the
 * switch, confirmed first; on, a banner says so, with Switch off. Either way the session restarts.
 * Switched on while `personName` answers, it waits for the answer's end, with Cancel meanwhile.
 */
export function AllowChangesBar({
  thread,
  personName,
}: {
  readonly thread: Thread;
  readonly personName: string;
}): ReactNode {
  const [confirming, setConfirming] = useState(false);
  const queryClient = useQueryClient();
  const switching = useMutation({
    mutationFn: (allowed: boolean) =>
      allowed ? allowChanges(thread.id) : switchChangesOff(thread.id),
    onSuccess: async (switched) => {
      queryClient.setQueryData(threadQueries.one(switched.id).queryKey, switched);
      // The switch is logged as a line.
      await queryClient.invalidateQueries(threadQueries.messages(switched.id));
      setConfirming(false);
    },
  });
  const allowed = thread.changesAllowed === true;
  const queued = !allowed && thread.changesAllowedQueued != null;
  const note = allowed
    ? "Changes allowed in this Thread: the Caretaker can do anything on the workstation except read your secrets"
    : queued
      ? `Changes will be allowed once ${personName} finishes this answer.`
      : "The Caretaker only reads in this Thread.";
  return (
    <>
      {switching.error && !confirming && (
        <RefusalAlert title="That didn't change" error={switching.error} />
      )}
      <p className={`thread-changes${allowed ? " allowed" : ""}`} role="note">
        <Icon name={allowed ? "shield-alert" : "eye"} size={14} />
        <span className="thread-changes-text">{note}</span>
        {queued ? (
          <Button
            size="sm"
            variant="secondary"
            loading={switching.isPending}
            onClick={() => switching.mutate(false)}
          >
            Cancel
          </Button>
        ) : allowed ? (
          <Button
            size="sm"
            variant="secondary"
            loading={switching.isPending}
            onClick={() => switching.mutate(false)}
          >
            Switch off
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="shield-alert" size={14} />}
            onClick={() => {
              switching.reset();
              setConfirming(true);
            }}
          >
            Allow changes
          </Button>
        )}
      </p>
      {confirming && (
        <Dialog
          size="small"
          title="Allow changes in this Thread?"
          onClose={() => setConfirming(false)}
          actions={
            <Button
              variant="danger"
              loading={switching.isPending}
              onClick={() => switching.mutate(true)}
            >
              Allow changes
            </Button>
          }
        >
          <div className="dialog-stack">
            {switching.error && (
              <RefusalAlert title="Changes weren't allowed" error={switching.error} />
            )}
            <p className="dialog-text">
              The Caretaker can read and edit any file and run any command on the workstation in
              this Thread, git push included. Your secrets stay refused: SSH keys, credentials,
              browser profiles, the Office identity and the database credentials.
            </p>
            <p className="dialog-text">
              {thread.state === "answering"
                ? `${personName} finishes this answer under the current rules; the session then restarts under the new ones.`
                : "The Caretaker's session restarts under the new rules."}
            </p>
          </div>
        </Dialog>
      )}
    </>
  );
}
