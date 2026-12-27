# 8 Risks

Covers: subscription terms, undocumented internals, unseen refusals, no sandbox, language servers, tools on the Tool shelf, quota, carrying a session to a Stand-in Engine, cache.

## Subscription terms

- Terms for programmatic use change; a multi-agent office running all day is a gray zone under "ordinary, individual usage".
- Mitigation: the engine boundary, pinned versions, the `-p` switch on each Claude Code engine, and engines of other engine types (Codex, Copilot CLI, the OpenAI-compatible API) ([5.4](5.4-the-engine.md)).

## Undocumented internals

- The skills allowlist's suffix matching and plugin detection were read from the binary.
- The permission behaviour comes from docs fetched as summaries.
- The [engine check](../engine-check.md) re-checks them on every version bump.

## Unseen refusals

- A turn refused for a used-up usage window is detected from the pinned SDK's typings and binary on the Claude Code engines and from the protocol on the Codex engine; neither has been recorded live.
- The engine-level reading of the usage windows hasn't run live on either platform either.

## No sandbox

- The Claude Code and OpenAI-compatible API engines have none: an Agent's shell can read and write outside the worktree.
- Installs and outside publishing rest on Agents following rules.
- Backstops: per-Stage commits, the HEAD check, the Office tools.
- The Codex engine's sandbox has been checked.

## Language servers

- They run Project code outside the hook, in read-only sessions too ([6](6-permissions-and-safety.md#language-servers-run-project-code)).

## Tools on the Tool shelf

- **A tool that may read The Office can send what it reads anywhere on the internet.** It starts with no access, only the user gives it, or [a person they let](2.19-tool-shelf.md#a-person-who-gives-access), the window that asks says so, secrets are never on the list, and the record shows which sites it reached ([2.19 Access](2.19-tool-shelf.md#access)).
  - One that names its sites is held to them, and one that reads anything private must name them. What stays open is that a named site sees all it is sent, that a browser other than Chrome or Edge may let a few words out, and that whoever a tool asks can search the web ([2.19.1 The ways round it](2.19.1-tool-access.md#the-ways-round-it)).
- **A tool that asks a person puts a program's words in front of an Agent with a person's whole Authority.** What a log or a web page says may read as an instruction. The words are marked as data, which only helps; what holds is that The Office refuses what is off limits in that Thread for good, that the tool begins at Asked first and that its tokens a day are limited ([2.19.1 Off limits to every tool](2.19.1-tool-access.md#off-limits-to-every-tool)).
  - The rest of the person's Authority is open to those words: what their card has at Allowed, such as creating Tasks, runs with nobody asked.
- **A tool allowed the home network can send any request to any device there,** and read and pass on what it answers; many devices at home ask for no sign-in. Only the user allows it, for one tool at a time, a version whose maker couldn't reach it themselves waits for the user, and The Office and its workstation stay refused ([2.19 The home network](2.19-tool-shelf.md#the-home-network)).
- **What a tool holds is no secret from Agents.** No Office tool gives an Agent its saved data, but its code can log or send that data and whatever else the tool may read, and Agents read its log ([2.19 Authority and tools](2.19-tool-shelf.md#authority-and-tools)).
- **Code written by an Agent runs on the server,** as a tool's background part. Each run is a container of its own with no network, nothing of the workstation mounted, none of The Office's secrets and hard limits, and runs only once the user, or a person they let, allows it ([2.19 Its isolation](2.19-tool-shelf.md#its-isolation)).
- What stays open is in 2.19's accepted limits, of [Agents and tools](2.19-tool-shelf.md#authority-and-tools), of [the page](2.19-tool-shelf.md#what-it-can-and-cant-do), of [the home network](2.19-tool-shelf.md#the-home-network) and of [the internet](2.19-tool-shelf.md#the-addresses-it-refuses).

## Quota

- Parallel sessions spend quota about N times as fast.
- Usage windows are account-wide, so per-session quota is only an estimate.

## Carrying a session to a Stand-in Engine

- It copies Claude Code's transcript files by their layout, which a Claude Code update may change.
- The engine check's carry-over cases guard it.
- Only Claude Code is carried: on a stand-in of another engine type a Thread goes on fresh, without its context ([5.4.6](5.4.6-stand-in-engines-and-usage-windows.md#stand-ins-of-another-engine-type)).

## Cache

- A Decision answered after more than an hour resumes on a cold cache; the label shows it, and the Context policy may start fresh.
