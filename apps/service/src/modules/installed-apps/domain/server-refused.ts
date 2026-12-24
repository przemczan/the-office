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
