import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  USE_SHELF_TOOL_VERSION_ACTION,
  type ShelfTool,
  type ShelfToolData,
  type ShelfToolDataCopy,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { Badge, Button, Dialog, RadioList } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import {
  SHELF_TOOLS,
  shelfToolQueries,
  startShelfToolVersionWithData,
} from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { takenBeforeWords, valuesWords } from "./saved-data-words.ts";

type StartWith = "copy" | "now";

/**
 * Use another version: a small confirmation, or, for one that reads an older shape than the saved
 * data has, the choice of the data it starts with (spec 2.19, "Going back").
 */
export function UseVersionDialog({
  tool,
  version,
  onClose,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [startWith, setStartWith] = useState<StartWith>("copy");
  const { data, error: dataError } = useQuery(shelfToolQueries.data(tool.id));
  const hasData = data !== undefined && data.values > 0;
  const readsOlderShape = hasData && version.dataFormat < data.dataFormat;
  // The newest one it can read.
  const copy = data?.copies.find(({ dataFormat }) => dataFormat <= version.dataFormat);
  const using = useMutation({
    mutationFn: () =>
      readsOlderShape
        ? startShelfToolVersionWithData(
            tool.id,
            version.number,
            startWith === "copy" ? (copy?.id ?? null) : null,
          )
        : callOfficeAction(USE_SHELF_TOOL_VERSION_ACTION, {
            toolId: tool.id,
            version: version.number,
          }),
    onSuccess: () => {
      onClose();
      showToast(`${tool.name} opens as version ${version.number} now.`);
    },
    // Refused too, as the data may have changed shape or the copy gone since they were read.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
  });
  return (
    <Dialog
      size={readsOlderShape ? "medium" : "small"}
      title={`Use version ${version.number}?`}
      unsavedChanges={false}
      onClose={onClose}
      actions={
        <Button
          variant="primary"
          loading={using.isPending || (data === undefined && dataError === null)}
          onClick={() => using.mutate()}
        >
          Use version {version.number}
        </Button>
      }
    >
      <div className="dialog-stack">
        {using.error && (
          <RefusalAlert title={`Version ${version.number} isn't in use`} error={using.error} />
        )}
        <p className="dialog-text">
          {tool.name} opens as version {version.number} for everyone.{" "}
          {!readsOlderShape && savedDataWords(version, hasData ? data : undefined)} The other
          versions stay in the list, and the next change is made from this one.
        </p>
        {readsOlderShape && (
          <DataToStartWith
            version={version.number}
            data={data}
            copy={copy}
            startWith={startWith}
            onChange={setStartWith}
            disabled={using.isPending}
          />
        )}
        {tool.access.some(({ setting }) => setting === "allowed") && (
          <p className="dialog-text">
            Reaching your home network is turned off until you allow it again on the Access tab.
          </p>
        )}
      </div>
    </Dialog>
  );
}

function savedDataWords(version: ShelfToolVersion, data: ShelfToolData | undefined): string {
  return data !== undefined && version.dataFormat > data.dataFormat
    ? "It keeps its saved data in another shape, so a copy from before is kept for 30 days, on the Data tab."
    : "Your saved data stays as it is.";
}

function DataToStartWith({
  version,
  data,
  copy,
  startWith,
  onChange,
  disabled,
}: {
  readonly version: number;
  readonly data: ShelfToolData;
  readonly copy: ShelfToolDataCopy | undefined;
  readonly startWith: StartWith;
  readonly onChange: (startWith: StartWith) => void;
  readonly disabled: boolean;
}): ReactNode {
  const name = useId();
  const asItIsNow = `${valuesWords(data.values)}, ${fileSizeWords(data.bytes)}. Version ${version} may show it wrong, or not open.`;
  if (copy === undefined) {
    return (
      <p className="dialog-text">
        The saved data changed shape since, and no copy version {version} can read is kept. So it
        starts with the data as it is now: {asItIsNow} That data is kept as a copy for 30 days, on
        the Data tab.
      </p>
    );
  }
  return (
    <>
      <p className="dialog-text">The saved data changed shape since. Which data to start with?</p>
      <RadioList
        label="Which data to start with"
        name={name}
        value={startWith}
        disabled={disabled}
        onChange={(picked) => onChange(picked === "now" ? "now" : "copy")}
        options={[
          {
            value: "copy",
            label: (
              <DataChoice
                title={`The copy from before ${takenBeforeWords(copy.before)}`}
                words={`Taken ${momentWords(copy.takenAt)}, with ${valuesWords(copy.values)}, ${fileSizeWords(copy.bytes)}. What you saved since isn't in it.`}
              />
            ),
            aside: <Badge size="sm">Recommended</Badge>,
          },
          {
            value: "now",
            label: <DataChoice title="The data as it is now" words={asItIsNow} />,
          },
        ]}
      />
      <p className="dialog-hint">
        The data you don't pick is kept as a copy for 30 days, on the Data tab.
      </p>
    </>
  );
}

function DataChoice({
  title,
  words,
}: {
  readonly title: string;
  readonly words: string;
}): ReactNode {
  return (
    <span className="tool-data-choice">
      <b>{title}</b>
      <small>{words}</small>
    </span>
  );
}
