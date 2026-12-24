import { z } from "zod";
import { SSH_PORT, sshHostSchema } from "./office-identity.js";
import { webEventSchema } from "./events.js";

export const SERVER_NAME_LIMIT = 100;

/** A Server's state (spec §2.18, "Server states"). */
export const serverStateSchema = z.enum([
  "reachable",
  "unreachable",
  "host-key-not-confirmed",
  "host-key-changed",
]);
export type ServerState = z.infer<typeof serverStateSchema>;

/** A host key a Server answered with, for the user to compare with what the Server itself says. */
export const serverHostKeySchema = z.object({
  /** As `ssh-keygen -l` names it: `ED25519`. */
  algorithm: z.string().min(1),
  /** As `ssh-keygen -l` prints it: `SHA256:` and the key's base64 digest. */
  fingerprint: z.string().min(1),
  /** What prints the same fingerprint on the Server itself. */
  fingerprintCommand: z.string().min(1),
});
export type ServerHostKey = z.infer<typeof serverHostKeySchema>;

export const confirmedServerHostKeySchema = serverHostKeySchema.extend({
  confirmedAt: z.iso.datetime(),
  confirmedBy: z.object({ userId: z.string().min(1), name: z.string().min(1) }),
});
export type ConfirmedServerHostKey = z.infer<typeof confirmedServerHostKeySchema>;

/** A machine The Office can reach over ssh (spec §2.18, "Server"); never an MCP server. */
export const serverSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  address: z.string().min(1),
  port: z.number().int(),
  state: serverStateSchema,
  /** Why the last connection test failed, in plain words; null unless Unreachable. */
  unreachableReason: z.string().min(1).nullable(),
  testedAt: z.iso.datetime(),
  confirmedHostKey: confirmedServerHostKeySchema.nullable(),
  /** The host key that waits for the user: the first one read, or one other than the confirmed. */
  hostKeyToConfirm: serverHostKeySchema.nullable(),
});
export type Server = z.infer<typeof serverSchema>;

/** `GET /servers`: every Server, by name. */
export const serverListSchema = z.array(serverSchema);
export type ServerList = z.infer<typeof serverListSchema>;

export const serverIdSchema = z.object({ id: z.uuid() });
export type ServerId = z.infer<typeof serverIdSchema>;

/** `POST /servers` and `PUT /servers/:id`: what the user gives of a Server, whole. */
export const serverGivenSchema = z.object({
  name: z.string().trim().min(1).max(SERVER_NAME_LIMIT),
  address: sshHostSchema.shape.host,
  port: sshHostSchema.shape.port.default(SSH_PORT),
});
export type ServerGiven = z.infer<typeof serverGivenSchema>;

/** `POST /servers/:id/host-key-confirmation`: the fingerprint the user compared and found the same. */
export const serverHostKeyConfirmationSchema = z.object({
  fingerprint: z.string().trim().min(1),
});
export type ServerHostKeyConfirmation = z.infer<typeof serverHostKeyConfirmationSchema>;

export const serverWebEventSchema = z.discriminatedUnion("type", [
  webEventSchema.extend({ type: z.literal("server.added"), serverId: z.uuid() }),
  webEventSchema.extend({ type: z.literal("server.changed"), serverId: z.uuid() }),
  webEventSchema.extend({ type: z.literal("server.removed"), serverId: z.uuid() }),
]);
export type ServerWebEvent = z.infer<typeof serverWebEventSchema>;
