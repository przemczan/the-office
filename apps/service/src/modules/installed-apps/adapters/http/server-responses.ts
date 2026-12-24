import type { Server, ServerHostKey } from "@the-office/contracts";
import { serverState, type HostKey, type Server as ServerRecord } from "../../domain/server.js";

export function toServerResponse(server: ServerRecord): Server {
  const { id, name, address, port, unreachableReason, confirmedHostKey, hostKeyToConfirm } = server;
  return {
    id,
    name,
    address,
    port,
    state: serverState(server),
    unreachableReason,
    testedAt: server.testedAt.toISOString(),
    confirmedHostKey: confirmedHostKey && {
      ...toHostKeyResponse(confirmedHostKey),
      confirmedAt: confirmedHostKey.confirmedAt.toISOString(),
      confirmedBy: confirmedHostKey.confirmedBy,
    },
    hostKeyToConfirm: hostKeyToConfirm && toHostKeyResponse(hostKeyToConfirm),
  };
}

function toHostKeyResponse({ type, fingerprint }: HostKey): ServerHostKey {
  // OpenSSH's own name of the algorithm: `ssh-ed25519`, `ssh-rsa` and `ecdsa-sha2-nistp256`.
  const algorithm = type.startsWith("ecdsa") ? "ecdsa" : type.replace(/^ssh-/, "");
  return {
    algorithm: algorithm.toUpperCase(),
    fingerprint,
    fingerprintCommand: `ssh-keygen -lf /etc/ssh/ssh_host_${algorithm}_key.pub`,
  };
}
