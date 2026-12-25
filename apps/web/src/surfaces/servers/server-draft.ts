import { serverGivenSchema, SSH_PORT, type Server, type ServerGiven } from "@the-office/contracts";

/** What the user is writing of a Server, the port as typed. */
export interface ServerDraft {
  readonly name: string;
  readonly address: string;
  readonly port: string;
}

/** The fields the user has written over a saved Server's, as typed. */
export type ServerEdits = Partial<ServerDraft>;

export const NEW_SERVER_DRAFT: ServerDraft = { name: "", address: "", port: String(SSH_PORT) };

export function draftOf({ name, address, port }: Server): ServerDraft {
  return { name, address, port: String(port) };
}

export function editsOf(draft: ServerDraft, server: Server): ServerEdits {
  const saved = draftOf(server);
  return {
    ...(draft.name !== saved.name && { name: draft.name }),
    ...(draft.address !== saved.address && { address: draft.address }),
    ...(draft.port !== saved.port && { port: draft.port }),
  };
}

export function draftChanged(draft: ServerDraft, server: Server): boolean {
  const saved = draftOf(server);
  return (
    draft.name.trim() !== saved.name ||
    draft.address.trim() !== saved.address ||
    draft.port.trim() !== saved.port
  );
}

/** The draft as the service takes it, or the first thing that keeps it from being sent. */
export function givenOf(
  draft: ServerDraft,
): { readonly given: ServerGiven } | { readonly problem: string } {
  const { name, address, port } = serverGivenSchema.shape;
  if (draft.name.trim() === "") return { problem: "Give it a name." };
  if (!name.safeParse(draft.name).success) return { problem: "Its name is too long." };
  if (draft.address.trim() === "") return { problem: "Give its address." };
  if (!address.safeParse(draft.address).success) {
    return { problem: "Its address must be a host name or an IP address." };
  }
  const typedPort = draft.port.trim();
  const portNumber = /^\d+$/.test(typedPort) ? Number(typedPort) : Number.NaN;
  if (!port.safeParse(portNumber).success) {
    return { problem: "Its port must be a number from 1 to 65535." };
  }
  return {
    given: { name: draft.name.trim(), address: draft.address.trim(), port: portNumber },
  };
}
