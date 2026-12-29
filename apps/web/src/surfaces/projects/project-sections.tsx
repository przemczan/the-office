import { useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AndroidEmulatorBlock } from "./android-emulator-block.tsx";
import { AppearanceBlock } from "./appearance-block.tsx";
import { BuildCacheBlock } from "./build-cache-block.tsx";
import { CiFailuresBlock } from "./ci-failures-block.tsx";
import { CommandsBlock } from "./commands-block.tsx";
import { DevicesBlock } from "./devices-block.tsx";
import { EngineBlock } from "./engine-block.tsx";
import { EnvironmentCheckBlock } from "./environment-check-block.tsx";
import { EnvironmentVariablesBlock } from "./environment-variables-block.tsx";
import { WorkstationCommandsBlock } from "./workstation-commands-block.tsx";
import { GitOperationsBlock } from "./git-operations-block.tsx";
import { FeaturesBlock } from "./features-block.tsx";
import { GitHubIssuesBlock } from "./issues/github-issues-block.tsx";
import { useOpenProject } from "./project-page.tsx";
import { ProjectSpaceBlock } from "./project-space-block.tsx";
import { RunEnvironmentBlock } from "./run-environment-block.tsx";
import { ServerValuesBlock } from "./server-values-block.tsx";
import { SharedCacheBlock } from "./shared-cache-block.tsx";
import { SkillsBlock } from "./skills-block.tsx";
import { TestInstancesBlock } from "./test-instances-block.tsx";
import { TestTargetsBlock } from "./test-targets-block.tsx";

export function ProjectCommandsSection(): ReactNode {
  return <CommandsBlock project={useOpenProject()} />;
}

/** The Project's environment, saved by its Save, and the check that tries the saved one. */
export function ProjectEnvironmentSection(): ReactNode {
  const project = useOpenProject();
  return (
    <>
      <EnvironmentVariablesBlock project={project} />
      <EnvironmentCheckBlock project={project} />
      <WorkstationCommandsBlock project={project} />
      <GitOperationsBlock project={project} />
    </>
  );
}

/** GitHub issues: Import issues…, the auto-import label and the write-back switches. */
export function ProjectIssuesSection(): ReactNode {
  return <GitHubIssuesBlock project={useOpenProject()} />;
}

/** CI: whether failed CI runs create Tasks, and those Tasks' Auto mode. */
export function ProjectCiSection(): ReactNode {
  return <CiFailuresBlock project={useOpenProject()} />;
}

/** Whether checks run in run environments, then the Shared cache those start with. */
export function ProjectRunEnvironmentSection(): ReactNode {
  const project = useOpenProject();
  return (
    <>
      <RunEnvironmentBlock project={project} />
      <SharedCacheBlock project={project} />
    </>
  );
}

/** The devices kept for the Project, then the Android version its Tasks' emulators start with. */
export function ProjectDevicesSection(): ReactNode {
  const project = useOpenProject();
  return (
    <>
      <DevicesBlock project={project} />
      <AndroidEmulatorBlock project={project} />
    </>
  );
}

/**
 * The Project's test targets, then its Test instances, launched on any branch, then its build
 * cache volume; a link to an instance lands on its row.
 */
export function ProjectTestTargetsSection(): ReactNode {
  const project = useOpenProject();
  const { testInstance } = useSearch({ from: "/projects/$projectId/test-targets" });
  return (
    <>
      <TestTargetsBlock project={project} />
      <TestInstancesBlock project={project} linkedTo={testInstance} />
      <BuildCacheBlock project={project} />
    </>
  );
}

export function ProjectEngineSection(): ReactNode {
  return <EngineBlock project={useOpenProject()} />;
}

export function ProjectSkillsSection(): ReactNode {
  return <SkillsBlock project={useOpenProject()} />;
}

export function ProjectServerValuesSection(): ReactNode {
  return <ServerValuesBlock project={useOpenProject()} />;
}

export function ProjectProjectSpaceSection(): ReactNode {
  return <ProjectSpaceBlock project={useOpenProject()} />;
}

export function ProjectFeaturesSection(): ReactNode {
  return <FeaturesBlock project={useOpenProject()} />;
}

export function ProjectAppearanceSection(): ReactNode {
  return <AppearanceBlock project={useOpenProject()} />;
}
