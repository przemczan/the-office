import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FilesSpaceHealth } from "@the-office/contracts";
import { Alert, Badge, Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, tryConnectionAgain } from "../../api/files.ts";
import { FILES_SPACES_HEALTH, statsQueries } from "../../api/telemetry.ts";
import { sizeWords, STORAGE_KIND_ICONS } from "../../shell/files-spaces/files-space-words.ts";
import { useTabVisible } from "../../shell/use-tab-visible.ts";
import { OfficeWideBadge, StatsBlock } from "./stats-parts.tsx";
import { TRY_AGAIN } from "./stats-words.ts";
import {
  COULDNT_READ_FILES_SPACES,
  FILES_SPACE_OK,
  FILES_SPACE_UNREACHABLE,
  FILES_SPACES,
  lastAnsweredWords,
  LOAD_NOW_WHEN,
  LOADING_FILES_SPACES,
  NEVER_ANSWERED,
  NOT_REPORTED,
  SPACE_LEFT,
  spaceLeftWords,
  TRYING_AGAIN,
} from "./system-health-words.ts";

/**
 * System health's Files spaces block (spec 2.11.3, Files spaces), the same on every range: each
 * Files space's state, when it last answered and its space left, read from its storage as the tab
 * opens and each minute while it is visible, never in the background. Left out while The Office
 * has no Files space.
 */
export function FilesSpacesBlock({ filtered }: { readonly filtered: boolean }): ReactNode {
  const visible = useTabVisible();
  const health = useQuery(statsQueries.filesSpacesHealth(visible));
  if (health.data?.length === 0) return null;
  const tryAgain = (): void => void health.refetch();
  return (
    <StatsBlock
      id="health-files-spaces"
      className="stats-span-12"
      title={FILES_SPACES}
      badge={<OfficeWideBadge filtered={filtered} />}
      when={LOAD_NOW_WHEN}
      loading={health.data === undefined && !health.isError}
      loaderLabel={LOADING_FILES_SPACES}
    >
      {health.data === undefined ? (
        <Alert
          tone="danger"
          title={COULDNT_READ_FILES_SPACES}
          action={
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Icon name="rotate-cw" size={13} />}
              disabled={health.isFetching}
              onClick={tryAgain}
            >
              {TRY_AGAIN}
            </Button>
          }
        >
          {health.error?.message}
        </Alert>
      ) : (
        <ul className="stats-files-spaces">
          {health.data.map((filesSpace) => (
            <FilesSpaceRow key={filesSpace.id} filesSpace={filesSpace} />
          ))}
        </ul>
      )}
    </StatsBlock>
  );
}

function FilesSpaceRow({ filesSpace }: { readonly filesSpace: FilesSpaceHealth }): ReactNode {
  const { name, kind, state, lastAnsweredAt, spaceLeft } = filesSpace;
  return (
    <li className="stats-files-space">
      <div className="stats-files-space-head">
        <span className="stats-files-space-name">
          <Icon name={STORAGE_KIND_ICONS[kind]} size={14} />
          {name}
        </span>
        <Badge tone={state.state === "ok" ? "success" : "danger"} dot>
          {state.state === "ok" ? FILES_SPACE_OK : FILES_SPACE_UNREACHABLE}
        </Badge>
        <span className="stats-files-space-figure">
          {lastAnsweredAt === null ? NEVER_ANSWERED : lastAnsweredWords(lastAnsweredAt)}
        </span>
        <span className="stats-files-space-figure">
          <span className="visually-hidden">{SPACE_LEFT}: </span>
          {spaceLeft === "not-reported" ? NOT_REPORTED : spaceLeftWords(sizeWords(spaceLeft))}
        </span>
      </div>
      {state.state === "unreachable" && (
        <UnreachableLine filesSpaceId={filesSpace.id} error={state.unreachable.error} />
      )}
    </li>
  );
}

/** The storage's error, with Try again, which runs the connection check. */
function UnreachableLine({
  filesSpaceId,
  error,
}: {
  readonly filesSpaceId: string;
  readonly error: string;
}): ReactNode {
  const queryClient = useQueryClient();
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(filesSpaceId),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: FILES_SPACES_HEALTH }),
        queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
        queryClient.invalidateQueries({ queryKey: filesSpaceQueries.one(filesSpaceId).queryKey }),
      ]);
    },
  });
  return (
    <div className="stats-files-space-unreachable">
      <p className="stats-files-space-error">{trying.error?.message ?? error}</p>
      <Button
        variant="secondary"
        size="sm"
        iconLeft={<Icon name="refresh-cw" size={13} />}
        loading={trying.isPending}
        onClick={() => trying.mutate()}
      >
        {trying.isPending ? TRYING_AGAIN : TRY_AGAIN}
      </Button>
    </div>
  );
}
