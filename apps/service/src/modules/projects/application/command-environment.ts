import { isOfficeOwnVariable } from "../../../platform/config/office-config.js";
import type { OperatingSystem } from "../../../platform/os/operating-system.js";
import type { ProjectEnvironment } from "../domain/project-environment.js";

/**
 * The variables a Project's commands run with: the service's own without The Office's
 * (isOfficeOwnVariable), with the Project's environment applied over them: `unset`, then `set`,
 * then `prependPath`.
 */
export function commandEnvironment(
  inherited: Readonly<Record<string, string | undefined>>,
  changes: ProjectEnvironment,
  { paths }: Pick<OperatingSystem, "paths">,
): Record<string, string> {
  const variables = new Map<string, string>();
  for (const [name, value] of Object.entries(inherited)) {
    if (value !== undefined && !isOfficeOwnVariable(name)) variables.set(name, value);
  }
  for (const name of changes.unset) variables.delete(name);
  for (const { name, value } of changes.set) variables.set(name, value);
  if (changes.prependPath.length > 0) {
    const inheritedPath = variables.get("PATH");
    variables.set(
      "PATH",
      [...changes.prependPath, ...(inheritedPath ? [inheritedPath] : [])].join(
        paths.pathListSeparator,
      ),
    );
  }
  return Object.fromEntries(variables);
}
