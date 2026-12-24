/** A change or a run of an Installed app that breaks its rules, with every reason. */
export class InstalledAppRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "InstalledAppRefused";
  }
}

export class InstalledAppNotFound extends Error {
  constructor(id: string) {
    super(`There is no Installed app "${id}".`);
    this.name = "InstalledAppNotFound";
  }
}

export class ProjectNotFound extends Error {
  constructor(id: string) {
    super(`There is no Project "${id}".`);
    this.name = "ProjectNotFound";
  }
}

export function appNameTaken(name: string): InstalledAppRefused {
  return new InstalledAppRefused([`This Project has an Installed app named ${name} already.`]);
}
