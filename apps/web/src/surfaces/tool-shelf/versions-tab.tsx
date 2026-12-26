import { useQuery } from "@tanstack/react-query";
import type { ShelfTool, ShelfToolDataCopy, ShelfToolVersion } from "@the-office/contracts";
import { Badge, Button, Card } from "@the-office/ui";
import { Fragment, useState, type ReactNode } from "react";
import { shelfToolQueries } from "../../api/shelf-tools.ts";
import { fileSizeWords } from "../../shell/repository-files/repository-files-words.ts";
import { dayOf, momentWords } from "../../shell/time.ts";
import { FilesDialog } from "./files-dialog.tsx";
import { useOpenTool } from "./open-tool-context.ts";
import { UseVersionDialog } from "./use-version-dialog.tsx";
import { needsReview, useOpenReview } from "./version-review.ts";

/** The Versions tab: every kept version, newest first, each to read or to use. */
export function VersionsTab(): ReactNode {
  const tool = useOpenTool();
  const copies = useQuery(shelfToolQueries.data(tool.id)).data?.copies ?? [];
  return (
    <div className="tool-tab-body">
      <Card title="Versions" subtitle={`${tool.versions.length} kept`} padding="none">
        <ul className="tool-rows" aria-label="Versions">
          {tool.versions.map((version, index) => {
            const before = tool.versions[index + 1];
            return (
              <Fragment key={version.number}>
                <VersionRow tool={tool} version={version} />
                {before && before.dataFormat !== version.dataFormat && (
                  <NewShapeLine copy={copies.find((copy) => isFromBefore(copy, version))} />
                )}
              </Fragment>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

function isFromBefore({ before }: ShelfToolDataCopy, version: ShelfToolVersion): boolean {
  return before.kind === "version" && before.version === version.number;
}

function NewShapeLine({ copy }: { readonly copy: ShelfToolDataCopy | undefined }): ReactNode {
  return (
    <li className="tool-new-shape">
      Saved data changed shape here.
      {copy && ` A copy from before it is kept until ${dayOf(copy.keptUntil)}.`}
    </li>
  );
}

function VersionRow({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
}): ReactNode {
  const [open, setOpen] = useState<"files" | "use">();
  const openReview = useOpenReview();
  const inUse = version.number === tool.versionInUse;
  const files = version.files === 1 ? "1 file" : `${version.files} files`;
  return (
    <li className="tool-row" data-in-use={inUse || undefined}>
      <span className="tool-version-number">{version.number}</span>
      <span className="tool-row-words">
        <b>{version.changed}</b>
        <small>
          By {version.madeBy}, {momentWords(version.madeAt)} · {files},{" "}
          {fileSizeWords(version.bytes)}
        </small>
      </span>
      <span className="tool-row-actions">
        <Button size="sm" variant="secondary" onClick={() => setOpen("files")}>
          Files
        </Button>
        {inUse ? (
          <Badge tone="success">In use</Badge>
        ) : version.number === tool.waitingVersion ? (
          <>
            <Badge tone="warning">Waits for you</Badge>
            <Button size="sm" variant="primary" onClick={() => openReview(version.number)}>
              Review
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              needsReview(tool, version) ? openReview(version.number) : setOpen("use")
            }
          >
            Use this version
          </Button>
        )}
      </span>
      {open === "files" && (
        <FilesDialog toolId={tool.id} version={version.number} onClose={() => setOpen(undefined)} />
      )}
      {open === "use" && (
        <UseVersionDialog tool={tool} version={version} onClose={() => setOpen(undefined)} />
      )}
    </li>
  );
}
