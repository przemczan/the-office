import { hostKeyOf } from "../../office-identity/index.domain.js";
import type { HostKey } from "./server.js";

function publicKey(typeAndKey: string): HostKey {
  const key = hostKeyOf(typeAndKey);
  if (key === undefined) throw new Error(`"${typeAndKey}" is no ssh public key.`);
  return key;
}

export const ED25519_KEY = publicKey(
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIIazEu89wgQZ4bqs3d63QSEzYVa0MuJ2e2gKTKqu+UUO",
);
export const ANOTHER_ED25519_KEY = publicKey(
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIC2qlhvoonlAi7vKu+ZR32+ZE7z44HNGj/mAn0NC85g4",
);
/** Reading a key checks its form alone, so these bytes stand for one. */
export const RSA_KEY = publicKey("ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQ==");
