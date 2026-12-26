/**
 * A repository's address without any sign-in: no password, no token and nothing after "?" or "#",
 * where one may hide too. Over ssh the user's name stays, as in git@github.com:owner/repo.git, since
 * the address doesn't work without it. Null for one The Office can't read, rather than a guess.
 */
export function addressWithoutSignIn(address: string): string | null {
  const given = address.trim();
  if (!given.includes("://")) return scpLikeWithoutSignIn(given);
  if (!URL.canParse(given)) return null;
  const url = new URL(given);
  url.password = "";
  if (!url.protocol.includes("ssh")) url.username = "";
  url.search = "";
  url.hash = "";
  return url.href;
}

/** `user@host:path`; a user holding a ":" carries a password, so it goes whole. */
function scpLikeWithoutSignIn(address: string): string {
  const [plain = ""] = address.split(/[?#]/);
  const at = plain.lastIndexOf("@");
  return plain.slice(0, Math.max(at, 0)).includes(":") ? plain.slice(at + 1) : plain;
}
