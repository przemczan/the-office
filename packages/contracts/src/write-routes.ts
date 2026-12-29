export type WriteRouteMethod = "POST" | "PUT" | "PATCH" | "DELETE";

/** A write route as its controller declares it, without `/api`: `"POST /tasks/:id/start"`. */
export type WriteRoute = `${WriteRouteMethod} /${string}`;

export interface UsersAloneRoute {
  readonly route: WriteRoute;
  /** The spec heading that says why, relative to `docs/spec/`: `"6-permissions-and-safety.md#secrets"`. */
  readonly specHeading: string;
}

export interface NoActionRoute {
  readonly route: WriteRoute;
  /** Why no Agent needs it, in one line. */
  readonly reason: string;
}

export interface KnownGapRoute {
  readonly route: WriteRoute;
  /**
   * The agent-parity analysis's mark for it: an Office tool does it by hand (`tool`), drafts it
   * (`proposal`), covers some of it (`partial`) or nothing does (`gap`). Every one is a tool
   * wanted: a route the user's alone or needing no action belongs in its own list instead.
   */
  readonly agent: "tool" | "proposal" | "partial" | "gap";
  readonly note?: string;
}

export interface WriteRouteRegister {
  readonly usersAlone: readonly UsersAloneRoute[];
  readonly noAction: readonly NoActionRoute[];
  readonly knownGaps: readonly KnownGapRoute[];
}

const THE_USERS_ALONE = "6-permissions-and-safety.md#the-users-alone";
const FINAL_CHECK = "2.21-experiments.md#how-it-stays-hidden";
const SERVERS = "2.18-installed-apps.md#who-may-do-what";

const USERS_ALONE: readonly UsersAloneRoute[] = [
  // Work: Tasks.
  {
    route: "POST /tasks/:id/branch-deletion",
    specHeading: THE_USERS_ALONE,
  },
  {
    route: "POST /initiatives/:id/projects/:projectId/branch-deletion",
    specHeading: THE_USERS_ALONE,
  },

  // A tick on a Done Task's Check yourself list is the user's word that they checked it.
  { route: "PUT /tasks/:taskId/check-yourself/:number/tick", specHeading: THE_USERS_ALONE },

  // Attachments: only the user who added one removes it.
  { route: "POST /attachments/remove", specHeading: THE_USERS_ALONE },

  // Decisions, Proposals, Threads.
  { route: "POST /proposals/:id/apply", specHeading: THE_USERS_ALONE },
  { route: "POST /proposals/:id/decline", specHeading: THE_USERS_ALONE },
  { route: "PUT /threads/:id/allow-changes", specHeading: THE_USERS_ALONE },
  { route: "DELETE /threads/:id/allow-changes", specHeading: THE_USERS_ALONE },
  { route: "POST /threads/:id/stop", specHeading: THE_USERS_ALONE },
  { route: "POST /chats/:roleKey/threads/delete", specHeading: THE_USERS_ALONE },

  // The fire alarm: an Agent may sound it, only the user eases it.
  { route: "POST /fire-alarm/all-clear", specHeading: THE_USERS_ALONE },
  { route: "PUT /fire-alarm/lifts/:threadId", specHeading: THE_USERS_ALONE },
  { route: "DELETE /fire-alarm/lifts/:threadId", specHeading: THE_USERS_ALONE },

  // Projects: running an Action, merging a pull request.
  {
    route: "POST /projects/:id/actions/:key/runs",
    specHeading: THE_USERS_ALONE,
  },
  { route: "POST /action-runs/:id/stop", specHeading: THE_USERS_ALONE },
  { route: "POST /pull-requests/:id/merge", specHeading: THE_USERS_ALONE },

  // Routines: one Confirm stands for every Task a Routine makes.
  { route: "POST /routines/:id/confirmation", specHeading: "2.20-routines.md#confirming" },

  // Experiments: the final check, which no Agent sees, and going on past the usage cap.
  { route: "PUT /experiments/:id/final-check", specHeading: FINAL_CHECK },
  { route: "DELETE /experiments/:id/final-check", specHeading: FINAL_CHECK },
  { route: "POST /experiments/:id/final-check/run", specHeading: FINAL_CHECK },
  { route: "POST /experiments/:id/final-check/stop", specHeading: FINAL_CHECK },
  {
    route: "POST /experiments/:id/past-usage-cap",
    specHeading: "2.21-experiments.md#the-usage-cap",
  },

  // Connected devices: the browser's device picker, or a pairing code typed from the phone.
  { route: "POST /tasks/:taskId/devices", specHeading: THE_USERS_ALONE },
  { route: "POST /tasks/:taskId/devices/wireless", specHeading: THE_USERS_ALONE },
  { route: "POST /projects/:projectId/devices", specHeading: THE_USERS_ALONE },
  { route: "POST /project-devices/:id/pair", specHeading: THE_USERS_ALONE },
  // Page bridge: sharing a tab with a Thread, and stopping the share.
  { route: "POST /shared-tabs", specHeading: THE_USERS_ALONE },
  { route: "DELETE /shared-tabs/:id", specHeading: THE_USERS_ALONE },

  // Credentials: they sign The Office in somewhere, or decide whom it trusts.
  { route: "POST /settings/engines/:engineId/sign-in", specHeading: THE_USERS_ALONE },
  { route: "POST /settings/engines/:engineId/sign-in/code", specHeading: THE_USERS_ALONE },
  { route: "DELETE /settings/engines/:engineId/sign-in", specHeading: THE_USERS_ALONE },
  { route: "PUT /settings/engines/:engineId/token", specHeading: THE_USERS_ALONE },
  { route: "PUT /settings/engines/:engineId/api-key", specHeading: THE_USERS_ALONE },
  { route: "POST /github/sign-in", specHeading: THE_USERS_ALONE },
  { route: "DELETE /github/sign-in", specHeading: THE_USERS_ALONE },
  { route: "PUT /settings/google-client", specHeading: THE_USERS_ALONE },
  { route: "DELETE /settings/google-client", specHeading: THE_USERS_ALONE },
  { route: "PUT /settings/openid-connect-provider", specHeading: THE_USERS_ALONE },
  { route: "DELETE /settings/openid-connect-provider", specHeading: THE_USERS_ALONE },
  { route: "POST /office-identity/ssh-key/regenerate", specHeading: THE_USERS_ALONE },
  { route: "POST /office-identity/known-hosts/scan", specHeading: THE_USERS_ALONE },
  { route: "POST /office-identity/known-hosts", specHeading: THE_USERS_ALONE },

  // Signing in and out, in every way: a person is never a user.
  { route: "POST /sign-in/first-user", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/password", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/set-password", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/code", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/github", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/google", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/openid-connect", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-in/passkey", specHeading: THE_USERS_ALONE },
  { route: "POST /sign-out", specHeading: THE_USERS_ALONE },

  // Users and First-run setup: signing in guards The Office against people without an account.
  { route: "POST /users", specHeading: THE_USERS_ALONE },
  { route: "POST /users/:userId/one-time-password", specHeading: THE_USERS_ALONE },
  { route: "DELETE /users/:userId", specHeading: THE_USERS_ALONE },
  { route: "POST /first-run-setup/close", specHeading: THE_USERS_ALONE },

  // The user's own account, notification settings among it: each user's own.
  { route: "PATCH /account", specHeading: THE_USERS_ALONE },
  { route: "POST /account/password", specHeading: THE_USERS_ALONE },
  { route: "PUT /account/appearance", specHeading: THE_USERS_ALONE },
  { route: "POST /account/authenticator", specHeading: THE_USERS_ALONE },
  { route: "POST /account/authenticator/confirm", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/authenticator", specHeading: THE_USERS_ALONE },
  { route: "POST /account/recovery-codes", specHeading: THE_USERS_ALONE },
  { route: "POST /account/passkeys", specHeading: THE_USERS_ALONE },
  { route: "PATCH /account/passkeys/:id", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/passkeys/:id", specHeading: THE_USERS_ALONE },
  { route: "POST /account/linked-identities/github", specHeading: THE_USERS_ALONE },
  { route: "POST /account/linked-identities/google", specHeading: THE_USERS_ALONE },
  { route: "POST /account/linked-identities/openid-connect", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/linked-identities/github", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/linked-identities/google", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/linked-identities/openid-connect", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/signed-in-devices/:id", specHeading: THE_USERS_ALONE },
  { route: "PUT /account/notifications/timing", specHeading: THE_USERS_ALONE },
  { route: "PUT /account/notifications/routing/:level", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/notifications/routing/:level", specHeading: THE_USERS_ALONE },
  { route: "PUT /account/notifications/muted-tools/:toolId", specHeading: THE_USERS_ALONE },
  { route: "DELETE /account/notifications/muted-tools/:toolId", specHeading: THE_USERS_ALONE },

  // Files spaces: adding and removing one are the user's alone.
  { route: "POST /files-spaces", specHeading: "2.17-files-space.md#who-may-do-what" },
  { route: "DELETE /files-spaces/:id", specHeading: "2.17-files-space.md#who-may-do-what" },
  // Setting a storage's credentials, and changing the storage or root folder, is the user's alone;
  // no Office tool sets or reads one. Cancelling the copy a storage change started is part of it.
  { route: "PUT /files-spaces/:id/storage", specHeading: THE_USERS_ALONE },
  {
    route: "POST /files-spaces/:id/copy/cancel",
    specHeading: "2.17-files-space.md#who-may-do-what",
  },
  // Emptying a Files space's bin and deleting from it for good are the user's alone.
  { route: "DELETE /files-spaces/:id/bin", specHeading: "2.17-files-space.md#who-may-do-what" },
  {
    route: "POST /files-spaces/:id/bin/deletions",
    specHeading: "2.17-files-space.md#who-may-do-what",
  },
  // The Tool shelf: what gives a tool back its page, its access and its saved data, and what loses
  // one for good.
  {
    route: "POST /shelf-tools/:toolId/switch-on",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/access",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/background/start-again",
    specHeading: "2.19-tool-shelf.md#when-it-is-stopped",
  },
  {
    route: "DELETE /shelf-tools/:toolId/data",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/data/copies/:copyId/bring-back",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/sites",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/secrets",
    specHeading: "2.19.1-tool-access.md#secrets",
  },
  {
    route: "DELETE /shelf-tools/:toolId/secrets",
    specHeading: "2.19.1-tool-access.md#secrets",
  },
  {
    route: "PUT /shelf-tools/:toolId/schedule",
    specHeading: "2.19.1-tool-access.md#schedule",
  },
  {
    route: "PUT /shelf-tools/:toolId/projects",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/installed-apps",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/people",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "PUT /shelf-tools/:toolId/token-limit",
    specHeading: "2.19.1-tool-access.md#the-daily-token-limit",
  },
  {
    route: "POST /shelf-tools/:toolId/questions/:questionId/answer",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/creates/:createId/answer",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/work-changes/:changeId/answer",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/versions/:version/use-reviewed",
    specHeading: "2.19-tool-shelf.md#who-gives-access",
  },
  {
    route: "POST /shelf-tools/:toolId/versions/:version/keep-unused",
    specHeading: "2.19-tool-shelf.md#a-version-that-waits-for-you",
  },
  {
    route: "DELETE /removed-shelf-tools/:toolId",
    specHeading: "2.19-tool-shelf.md#removing-a-tool",
  },
  // The tools' folder, where tools keep files, and what the move to another one left.
  { route: "PUT /shelf-tools-folder", specHeading: "2.17-files-space.md#the-tools-folder" },
  {
    route: "POST /shelf-tools-folder/move-the-rest",
    specHeading: "2.19.1-tool-access.md#choosing-another-tools-folder",
  },
  {
    route: "POST /shelf-tools-folder/cancel-move",
    specHeading: "2.19.1-tool-access.md#choosing-another-tools-folder",
  },
  {
    route: "POST /shelf-tools-folder/leftovers/:leftoverId/remove",
    specHeading: "2.19.1-tool-access.md#choosing-another-tools-folder",
  },
  {
    route: "POST /shelf-tools/:toolId/folder",
    specHeading: "2.19.1-tool-access.md#when-its-files-space-doesnt-answer",
  },
  // Servers: the machines The Office reaches over ssh, and the host keys it trusts.
  { route: "POST /servers", specHeading: SERVERS },
  { route: "PUT /servers/:id", specHeading: SERVERS },
  { route: "DELETE /servers/:id", specHeading: SERVERS },
  { route: "POST /servers/:id/host-key-confirmation", specHeading: SERVERS },
  { route: "POST /servers/:id/connection-test", specHeading: SERVERS },
  { route: "POST /servers/connection-tests", specHeading: SERVERS },
  // Installed apps: what runs on a Server, and the key and setup that let The Office in.
  { route: "POST /projects/:projectId/installed-apps", specHeading: SERVERS },
  { route: "PUT /installed-apps/:id", specHeading: SERVERS },
  { route: "DELETE /installed-apps/:id", specHeading: SERVERS },
  { route: "PUT /installed-apps/:id/commands/:operation", specHeading: SERVERS },
  { route: "PUT /installed-apps/:id/permissions", specHeading: SERVERS },
  { route: "POST /installed-apps/:id/texts-to-hide", specHeading: SERVERS },
  { route: "DELETE /installed-apps/:id/texts-to-hide/:textId", specHeading: SERVERS },
  { route: "POST /installed-apps/:id/key", specHeading: SERVERS },
  { route: "POST /installed-apps/:id/setup-check", specHeading: SERVERS },
  { route: "POST /installed-apps/:id/full-access/check", specHeading: SERVERS },
  { route: "DELETE /installed-apps/:id/full-access", specHeading: SERVERS },
];

const NO_ACTION: readonly NoActionRoute[] = [
  // The Android emulator (spec 2.13.1, "The Agent's tools", not built yet).
  {
    route: "POST /tasks/:taskId/emulator",
    reason:
      "An Agent's own tool for it, start_android_emulator, is made with its group in Authority.",
  },
  {
    route: "POST /emulators/:id/shut-down",
    reason:
      "An Agent's own tool for it, shut_down_android_emulator, is made with its group in Authority.",
  },
  // The Tool shelf: a tool's page, which no Agent opens.
  {
    route: "POST /shelf-tools/:toolId/page-passes",
    reason: "Gives the browser the address a tool's frame opens; no Agent opens a tool.",
  },
  {
    route: "DELETE /shelf-tools/:toolId/page-passes/:pass",
    reason: "Ends that address as the browser closes the tool; no Agent opens a tool.",
  },
  {
    route: "POST /shelf-tools/:toolId/calls",
    reason: "Carries what an open tool asks for itself; no Agent calls a tool or in its name.",
  },

  // Checks: they change nothing, and the actions' tools check first.
  { route: "POST /tasks/:id/stages/check", reason: "Checks edited Stages; changes nothing." },
  { route: "POST /pipelines/check", reason: "Checks a Pipeline; changes nothing." },
  { route: "POST /project-pipelines/check", reason: "Checks a Project Pipeline; changes nothing." },
  { route: "POST /stage-templates/check", reason: "Checks a Stage template; changes nothing." },
  {
    route: "POST /settings/prompt-templates/:key/check",
    reason: "Checks a Prompt template; changes nothing.",
  },
  {
    route: "POST /mcp-servers/pasted-config",
    reason: "Reads a pasted MCP config into the add form; changes nothing.",
  },
  {
    route: "POST /installed-apps/:id/status-field-trials",
    reason: "Reads the last status by other Status fields; changes nothing.",
  },

  // The browser's own: "seen", activity, refreshes and uploaded bytes.
  { route: "PUT /threads/:id/seen", reason: "Marks what the signed-in user has seen." },
  { route: "POST /activity", reason: "Reports the signed-in user as active." },
  {
    route: "POST /notifications/:id/opened",
    reason: "Tells that the signed-in user opened what a tool told them.",
  },
  {
    route: "POST /pull-requests/refresh",
    reason: "Refreshes the pull requests from the code host.",
  },
  { route: "POST /ci-runs/refresh", reason: "Refreshes the CI runs from the code host." },
  {
    route: "POST /threads/:id/images",
    reason: "Keeps a pasted image's bytes for the message the user sends.",
  },
  {
    route: "POST /skills/uploads",
    reason: "A skill's uploaded bytes; install_skill installs from a source.",
  },
  {
    route: "POST /skills/:name/versions",
    reason: "An uploaded skill's next version, as bytes; edit_skill saves a written skill's.",
  },
  { route: "POST /roles/:key/avatar", reason: "An uploaded Avatar's bytes." },
  {
    route: "POST /projects/:id/images/:image/:palette",
    reason: "An uploaded Icon's or Logo's bytes.",
  },
  {
    route: "POST /projects/:id/test-targets/chat",
    reason: "Opens the onboarding holder's chat, which drafts with change_project_settings.",
  },
  {
    route: "POST /installed-apps/:id/commands-chat",
    reason:
      "Opens the onboarding holder's chat, the user's word that it may use propose_installed_app_commands for this app.",
  },

  // Written by hand, one tool for the call: the route is the user's, the tool the person's.
  {
    route: "POST /tasks/:id/attachments/files",
    reason: "The user's upload from their device, multipart; Agents use attach_file.",
  },
  {
    route: "POST /tasks/:id/attachments/files-space-links",
    reason: "Agents link or attach with attach_file.",
  },
  {
    route: "POST /tasks/:id/attachments/files-space-copies",
    reason: "Agents link or attach with attach_file.",
  },
  {
    route: "POST /projects/:id/commands",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/commands/:key",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "DELETE /projects/:id/commands/:key",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/install-command",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/install-inputs",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/environment",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/test-targets",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/actions",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/pipeline-for-publishing-a-branch",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/run-environment",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },
  {
    route: "PUT /projects/:id/android-version",
    reason:
      "One section of change_project_settings, one held call through the route's own Projects method.",
  },

  {
    route: "PUT /installed-apps/:id/notes",
    reason: "The user writes the Notes; an Agent proposes them with propose_installed_app_notes.",
  },
  {
    route: "POST /installed-apps/:id/readings/:operation",
    reason:
      "Status and Logs for the user; an Agent runs them with read_installed_app_status and _logs.",
  },
  {
    route: "POST /installed-apps/:id/changes/:operation",
    reason:
      "For the user; an Agent has restart_, back_up_ and update_installed_app, ruled by the app too.",
  },

  // Sign-in plumbing and the session's hook.
  {
    route: "POST /sign-in/passkey/options",
    reason: "The browser's passkey challenge for signing in.",
  },
  {
    route: "POST /account/passkeys/options",
    reason: "The browser's passkey challenge for adding one.",
  },
  {
    route: "POST /engine/claude-code-p/hook",
    reason: "Called by a -p session's hook, not by a user.",
  },
  {
    route: "POST /files-spaces/:id/connection-check",
    reason:
      "Try again runs the connection check, which an Agent's next call to the storage runs too.",
  },
  {
    route: "POST /files-spaces/:id/uploads",
    reason: "An Agent saves a worktree file with save_to_files_space.",
  },
  {
    route: "PUT /files-spaces/:id/uploads/:uploadId/parts/:part",
    reason: "An Agent saves a worktree file with save_to_files_space.",
  },
  {
    route: "POST /files-spaces/:id/uploads/:uploadId/complete",
    reason: "An Agent saves a worktree file with save_to_files_space.",
  },
  {
    route: "DELETE /files-spaces/:id/uploads/:uploadId",
    reason: "An Agent saves a worktree file with save_to_files_space.",
  },
];

const KNOWN_GAPS: readonly KnownGapRoute[] = [
  // Work: Tasks.
  { route: "POST /tasks", agent: "tool", note: "create_task (hand-written)" },
  { route: "PUT /tasks/:id/tags", agent: "partial", note: "write_tags, planning Threads only" },
  {
    route: "PUT /tasks/:id/caused-by",
    agent: "partial",
    note: "write_bug_details, planning Threads only",
  },
  {
    route: "PUT /tasks/:id/found-in-version",
    agent: "partial",
    note: "write_bug_details, planning Threads only",
  },

  // Work: Ideas, Initiatives, Attachments, views.
  { route: "POST /ideas", agent: "tool", note: "capture_idea (hand-written)" },
  {
    route: "PUT /initiatives/:id/pipelines",
    agent: "partial",
    note: "choose_pipeline, one Project at a time",
  },
  { route: "POST /initiatives/:id/shaping", agent: "gap" },
  { route: "POST /initiatives/:id/planning", agent: "gap" },
  { route: "POST /initiatives/:id/plan-with", agent: "gap" },
  { route: "POST /ideas/:id/attachments/links", agent: "gap" },
  { route: "POST /ideas/:id/attachments/files", agent: "gap" },
  { route: "POST /initiatives/:id/attachments/links", agent: "gap" },
  { route: "POST /initiatives/:id/attachments/files", agent: "gap" },

  // Decisions, Proposals, Threads.
  {
    route: "POST /decisions/:id/answer",
    agent: "partial",
    note: "answer_decision; an approval and the Bug Task's creation stay the user's (2.4.2)",
  },
  { route: "POST /chats/:roleKey/threads", agent: "partial", note: "consult, post_link_card" },
  {
    route: "POST /tasks/:taskId/conversation/:roleKey/thread",
    agent: "partial",
    note: "consult, post_link_card",
  },
  { route: "POST /threads/:id/messages", agent: "partial", note: "consult" },
  { route: "PUT /threads/:id/title", agent: "gap" },
  { route: "PUT /threads/:id/context-override", agent: "gap" },

  // Projects and their settings.
  { route: "POST /projects", agent: "proposal", note: "propose_project" },
  { route: "POST /repositories/clones", agent: "proposal", note: "propose_project" },
  {
    route: "POST /projects/:id/environment-check",
    agent: "tool",
    note: "run_environment_check (hand-written)",
  },

  // People and Role cards.
  {
    route: "POST /roles/:key/memory",
    agent: "tool",
    note: "remember (hand-written), one's own Memory only",
  },
  { route: "DELETE /roles/:key/memory", agent: "gap" },

  // Test instances, Connected devices.
  {
    route: "POST /devices/:id/disconnect",
    agent: "gap",
    note: "wanted: an Agent gives back a device it lent, as any user disconnects one (2.13)",
  },
  { route: "PATCH /project-devices/:id", agent: "gap" },
  { route: "DELETE /project-devices/:id", agent: "gap" },
];

/**
 * Every write route the service serves that isn't an Office action (spec 5.4.1, "Office actions"),
 * seeded from the agent-parity analysis's table and grouped by its sections: the user's alone, with
 * the spec heading that says why; needing no action, with a one-line reason; or a known gap.
 * `knownGaps` only shrinks: a route leaves it when it becomes an Office action or gets a written
 * reason, and `write-routes.test.ts` fails when it holds more than its tracked count.
 * `app.module.test.ts` fails for a route in none of these, and for an entry whose route is gone.
 */
export const WRITE_ROUTE_REGISTER: WriteRouteRegister = {
  usersAlone: USERS_ALONE,
  noAction: NO_ACTION,
  knownGaps: KNOWN_GAPS,
};
