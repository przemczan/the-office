/** A change of a Server that breaks its rules, with every reason. */
export class ServerRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "ServerRefused";
  }
}

export class ServerNotFound extends Error {
  constructor(id: string) {
    super(`There is no Server "${id}".`);
    this.name = "ServerNotFound";
  }
}

export function nameTaken(name: string): ServerRefused {
  return new ServerRefused([`There is a Server named ${name} already.`]);
}

export function appsOnServer(names: readonly string[]): ServerRefused {
  const last = names.at(-1) ?? "";
  return new ServerRefused([
    names.length === 1
      ? `1 Installed app is on it: ${last}. Remove it first.`
      : `${names.length} Installed apps are on it: ${names.slice(0, -1).join(", ")} and ${last}. Remove them first.`,
  ]);
}
