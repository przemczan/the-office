import { pipelinesWebEventSchema, type StageRun, type WebEvent } from "@the-office/contracts";
import { readStageRunLiveOutput, STAGE_RUN_ENDED } from "../../api/pipelines.ts";
import { useStreamedLog, type StreamedLog } from "../../shell/use-streamed-log.ts";

/** Whether a Script Stage's run still runs, as the last read answered. */
type Running = boolean;

/**
 * What a running Script Stage run's commands have printed, read from the start, then on from where
 * it is: each second while it runs and at once when a Stage run of the Task ends.
 */
export function useLiveCommandOutput(taskId: string, run: StageRun): StreamedLog<Running> {
  return useStreamedLog<Running>({
    id: run.id,
    read: async (runId, from, signal) => {
      const answer = await readStageRunLiveOutput(taskId, runId, from, signal);
      return { text: answer.text, nextOffset: answer.nextOffset, state: answer.running };
    },
    isActive: (running) => running,
    eventType: STAGE_RUN_ENDED,
    isAbout: (event: WebEvent) => {
      const ended = pipelinesWebEventSchema.safeParse(event);
      return ended.success && ended.data.type === STAGE_RUN_ENDED && ended.data.taskId === taskId;
    },
  });
}
