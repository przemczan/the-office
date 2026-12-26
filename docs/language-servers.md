# Language servers

What gives every session on a Claude Code engine its `LSP` tool ([spec §5.4](spec/5.4-the-engine.md#defaults)): the servers installed on the workstation, found on the session's `PATH`. The arguments each runs with are in `LANGUAGE_SERVERS` (`apps/service/src/modules/engine/domain/language-servers.ts`). What the engine does with them is recorded by the engine check's `engine.lsp-tool` ([engine-check.md](engine-check.md)).

## What is installed

| Server | Command | Version | Comes with |
|---|---|---|---|
| TypeScript and JavaScript | `typescript-language-server` | 6.0.3 | `typescript` 6.0.3, the `tsserver` it falls back on: TypeScript 7 ships none |
| C and C++ | `clangd` | 23.1.0 | |
| Kotlin | `kotlin-lsp` | 271.6135.0 (JetBrains' Kotlin server, pre-release, [which expires](#when-a-kotlin-build-expires)) | its own Java, in the archive's `jbr/`, so no JDK is needed |

The Office's own machine (Ubuntu 24.04 x64) has them: 1.4 GB in `/opt/language-servers`, each command linked into `/usr/local/bin`.

## Repeating it

**Linux:** run `tools/language-servers/install-linux.sh` as root. It needs Node at `.nvmrc`'s version, `curl`, `unzip` and `tar`, checks each download against its pinned SHA-256, and ends by printing each server's version. On every run it also starts the Kotlin server and waits for its answer to LSP's `initialize` (`tools/language-servers/src/main.ts`), before it links `kotlin-lsp` to that build's `bin/intellij-server`: a build that doesn't answer fails the script, which shows what the server wrote and leaves the link as it was. A version change is a change of that script and of the table above. To remove them, delete `/opt/language-servers` and the three links.

The Office names each server to the engine by its command's bare name, never a path: Claude Code refuses a command holding a space unless it starts with `/` ("Command should not contain spaces"), and the engine looks a bare name up on its own `PATH` (the session's).

A server missing from the workstation is left out of new sessions, whose brief says so; nothing else changes. A session keeps the servers it started with on each resume.

## When a Kotlin build expires

JetBrains' pre-release builds of the Kotlin server stop working some time after their release.

- **How it shows:** every Kotlin LSP call fails, as the server quits at its start with "This build of kotlin-server has expired". `kotlin-lsp --version` still works, so it proves nothing. To check the server, run `node tools/language-servers/src/main.ts kotlin-lsp --stdio`.
- **When it is noticed:** the install script notices it, and only when it runs. Nothing watches for an expiry between installs.
- **Old builds are taken down:** JetBrains removes some of them, so an old pin may no longer download. Moving to a newer build is the only lasting fix.

To move to a newer build:

1. Find the newest one in [the releases of `Kotlin/kotlin-lsp`](https://github.com/Kotlin/kotlin-lsp/releases) whose standalone archive for Linux x64 (`kotlin-server-<version>.tar.gz`) still downloads.
2. Set `KOTLIN_SERVER_VERSION` and `KOTLIN_SERVER_SHA256` in `tools/language-servers/install-linux.sh`; the SHA-256 is the archive's, which the release links beside it.
3. Run the script as root. If the new build doesn't answer, the script fails and the link stays as it was.
4. Update the table above, and delete the old build's folder in `/opt/language-servers` (about 1.2 GB) once no session uses it.

## How each behaves

Measured on the Office's own machine, through the pinned engine.

- **TypeScript:** the first answer in a the-office worktree takes about 14 s, while `tsserver` loads the project. `useSyntaxServer: "never"` makes it wait for that: its syntax server would answer at once, stopping a definition at the import line. Writes nothing into the folder.
- **C and C++:** answers in about 2 s. `--background-index=false` keeps `.cache/clangd` out of the folder, so it knows the files open and what they include, and finds no definition across translation units without a `compile_commands.json`.
- **Kotlin:** imports the Gradle project first, running its build scripts, and until that ends, about a minute on a small sample, it answers "No definition found" where it knows better; hover answers sooner. So retry after a first empty answer.

## What to watch

- **Memory (Kotlin):** on a two-file Gradle sample the server peaked at about 1.5 GB resident, and the import left a Gradle daemon of about 760 MB. A server starts at the first LSP call or Edit on a `.kt` file, so each session working in Kotlin has its own, and the machine has 10 GB. The server ends with its session. **The Gradle daemon outlives it** (Gradle's own idle timeout, 3 hours by default); sessions on one Gradle version share it.
- **One Kotlin server per folder:** the server locks its index of the folder it opens, so while one runs there, a second one on the same folder answers `initialize` with the error "Another process holds the database", and that session has no Kotlin answers. This is no expiry. Servers on different folders run side by side. The install script's check opens no folder, so it clashes only with another check running at the same time.
- **What a server writes:** Kotlin's import writes `.gradle/` into the folder it opens, which a Gradle project ignores in git, and downloads Gradle and the project's dependencies into `~/.gradle`, its own index going to `~/.cache/JetBrains` (about 550 MB together on the sample). TypeScript and `clangd`, as started here, wrote nothing.
- **What the tool hides:** the engine filters out locations in files git ignores, so a definition in `node_modules` or a generated folder reads "No definition found". A sample to try a server on must not sit in a git-ignored folder.
- **Project code runs:** Gradle build scripts and tsconfig plugins run outside the hook, in read-only sessions too ([spec §6](spec/6-permissions-and-safety.md)).
