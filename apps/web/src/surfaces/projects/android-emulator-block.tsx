import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { AndroidEmulatorWorkstation, Project } from "@the-office/contracts";
import { Alert, GroupedSelect, type GroupedSelectOption } from "@the-office/ui";
import type { ReactNode } from "react";
import { deviceQueries } from "../../api/devices.ts";
import { changeAndroidVersion, projectQueries } from "../../api/projects.ts";
import { BlockLoaderOrProblem } from "../../shell/block-loader.tsx";
import { SavesCaption } from "../../shell/card-parts.tsx";
import { useToast } from "../../shell/toasts.tsx";
import {
  EMULATOR_NEEDS_RUN_ENVIRONMENT,
  emulatorNoteWords,
  NEWEST_INSTALLED,
  notInstalledLabel,
  VERSION_HINT,
  versionChosenWords,
  versionGoneWords,
  workstationLacks,
} from "./android-emulator-words.ts";
import { ProjectBlock } from "./project-block.tsx";

/** Newest installed as the select's value, which no version's name is. */
const NEWEST = "newest";

/**
 * The Android emulator card under Devices (spec screens/project-page.md, "Android emulator";
 * 2.13.1, "The Android version"): the version the Project's emulators start with, of those
 * installed on the workstation, and what keeps one from starting. A chosen version that is gone
 * stays chosen, as the Project may need just that one.
 */
export function AndroidEmulatorBlock({ project }: { readonly project: Project }): ReactNode {
  const workstation = useQuery(deviceQueries.emulatorWorkstation());
  const queryClient = useQueryClient();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (version: string | null) => changeAndroidVersion(project.id, version),
    onSuccess: (saved) => {
      queryClient.setQueryData(projectQueries.one(saved.id).queryKey, saved);
      showToast(versionChosenWords(saved.name, saved.androidVersion));
    },
  });
  const runEnvironmentOn = project.runEnvironment === "on";
  // Connected devices read off while Run environment isn't On, which the card itself says.
  if (runEnvironmentOn && !project.features["connected-devices"]) return null;
  return (
    <ProjectBlock icon="smartphone" title="Android emulator" actions={<SavesCaption />}>
      <p className="project-block-text">{emulatorNoteWords(project.name)}</p>
      <div className="project-emulator">
        {!runEnvironmentOn && <Alert tone="warning">{EMULATOR_NEEDS_RUN_ENVIRONMENT}</Alert>}
        {workstation.data === undefined ? (
          <BlockLoaderOrProblem shape="rows" count={1} reads={[workstation]} />
        ) : (
          <>
            <div className="project-emulator-version">
              <GroupedSelect
                label="Android version"
                hint={VERSION_HINT}
                value={project.androidVersion ?? NEWEST}
                groups={[{ options: versionChoices(workstation.data, project.androidVersion) }]}
                disabled={
                  !runEnvironmentOn || workstation.data.versions.length === 0 || saving.isPending
                }
                onChange={(value) => {
                  const version = value === NEWEST ? null : value;
                  if (version !== project.androidVersion) saving.mutate(version);
                }}
              />
            </div>
            <WorkstationWarnings
              workstation={workstation.data}
              androidVersion={project.androidVersion}
            />
          </>
        )}
        {saving.error && (
          <p className="project-block-error" role="alert">
            {saving.error.message}
          </p>
        )}
      </div>
    </ProjectBlock>
  );
}

/** Newest installed with what it is now, the installed ones newest first, and the chosen one gone. */
function versionChoices(
  { versions }: AndroidEmulatorWorkstation,
  chosen: string | null,
): GroupedSelectOption[] {
  const [newest] = versions;
  return [
    { value: NEWEST, label: NEWEST_INSTALLED, ...(newest !== undefined && { line: newest }) },
    ...versions.map((version) => ({ value: version, label: version })),
    ...(isGone(chosen, versions)
      ? [
          {
            value: chosen,
            label: notInstalledLabel(chosen),
          },
        ]
      : []),
  ];
}

function isGone(chosen: string | null, versions: readonly string[]): chosen is string {
  return chosen !== null && !versions.includes(chosen);
}

function WorkstationWarnings({
  workstation,
  androidVersion,
}: {
  readonly workstation: AndroidEmulatorWorkstation;
  readonly androidVersion: string | null;
}): ReactNode {
  const lacks = workstationLacks(workstation);
  const { versions } = workstation;
  return (
    <>
      {/* With none installed there is no other to choose: what the workstation lacks says it. */}
      {versions.length > 0 && isGone(androidVersion, versions) && (
        <Alert tone="warning">{versionGoneWords(androidVersion)}</Alert>
      )}
      {lacks !== undefined && (
        <Alert tone="warning">
          {lacks}{" "}
          <Link to="/settings/office-limits" search={{ tab: "services" }}>
            Settings › Services
          </Link>
        </Alert>
      )}
    </>
  );
}
