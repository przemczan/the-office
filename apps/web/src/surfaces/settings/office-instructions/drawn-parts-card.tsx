import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, Switch } from "@the-office/ui";
import type { ReactNode } from "react";
import { changeDrawnPartsSetting, drawnPartsSettingQuery } from "../../../api/conversations.ts";
import { CardProblem, CardTitle, SavesCaption } from "../../../shell/card-parts.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";

/** Whether people may answer with drawn parts in chats (spec §2.4.4, "Drawn parts"). */
export function DrawnPartsCard(): ReactNode {
  const saved = useQuery(drawnPartsSettingQuery());
  const queryClient = useQueryClient();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: changeDrawnPartsSetting,
    onSuccess: (result) => {
      queryClient.setQueryData(drawnPartsSettingQuery().queryKey, result);
      showToast(
        result.drawnParts
          ? "Drawn parts are on, from each chat's next message."
          : "Drawn parts are off, from each chat's next message.",
      );
    },
  });
  if (!saved.data) return <CardProblem title="Drawn parts can't be read" error={saved.error} />;
  return (
    <Card title={<CardTitle icon="chart-column">Drawn parts</CardTitle>} actions={<SavesCaption />}>
      <div className="office-instructions">
        <p className="card-note">
          In a chat, a person may answer with a chart, stat cards, a comparison or a list of Tasks
          when a picture says more than a sentence or a small table. While this is on, each chat
          session is told so in a line, and reads how to draw only when an answer needs it. Off adds
          nothing to a session, and answers already drawn stay as they are.
        </p>
        <Switch
          label="Answer with drawn parts in chats"
          checked={saving.isPending ? saving.variables : saved.data.drawnParts}
          disabled={saving.isPending}
          onChange={(drawnParts) => saving.mutate(drawnParts)}
        />
        {saving.error && <RefusalAlert title="Drawn parts weren't saved" error={saving.error} />}
      </div>
    </Card>
  );
}
