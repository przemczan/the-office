/**
 * Every call to another machine The Office records (glossary, External call), by the service it
 * goes to. The names are what Stats, the spans and the metrics show, so one is never made from an
 * address, an argument or anything else a caller was given.
 */
export const EXTERNAL_CALLS = {
  git: ["fetch", "push", "delete branch", "clone", "list branches", "list versions"],
  GitHub: [
    "register app",
    "exchange sign-in code",
    "refresh sign-in",
    "revoke sign-in",
    "read user",
    "list installations",
    "list repositories",
    "read repository",
    "open pull request",
    "list pull requests",
    "read pull request",
    "merge pull request",
    "close pull request",
    "read checks",
    "list CI runs",
    "read CI run",
    "rerun CI run",
    "list CI jobs",
    "download job log",
    "list workflows",
    "read workflow",
    "start workflow",
    "list branches and tags",
    "read tag",
    "list issues",
    "read issue",
    "comment on issue",
    "close issue",
    "reopen issue",
    "list releases",
    "list tags",
    "list commits",
    "read file",
    "read host keys",
  ],
  ssh: ["read host keys", "check connection", "read status", "read logs"],
  "Files space storage": [
    "connect",
    "list folder",
    "read details",
    "read file",
    "write file",
    "make folder",
    "move",
    "copy",
    "delete",
  ],
  "Sign-in provider": ["Google sign-in", "OpenID Connect discovery", "OpenID Connect sign-in"],
} as const;

export type ExternalService = keyof typeof EXTERNAL_CALLS;

export type ExternalOperation<Service extends ExternalService> =
  (typeof EXTERNAL_CALLS)[Service][number];

/** A service with one of its own operations. */
export type ExternalCallName = {
  [Service in ExternalService]: {
    readonly service: Service;
    readonly operation: ExternalOperation<Service>;
  };
}[ExternalService];
