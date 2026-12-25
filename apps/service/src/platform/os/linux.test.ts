import { afterEach, describe, expect, it, vi } from "vitest";
import { linux } from "./linux.js";

const homeDirectory = "/home/office";

/**
 * linux.ts loaded anew, as in a process that hasn't taken the report yet, leaving the modules
 * other test files share. The query ends in .ts because SWC compiles only ids that do.
 */
const freshLinux = async (load: string) => {
  const path = `./linux.ts?${load}.ts`;
  const fresh = (await import(path)) as { linux: typeof linux };
  return () =>
    fresh.linux({ variables: {}, homeDirectory, userId: 1000, groupId: 1000 }).claudeCodeBinaries;
};

describe("linux", () => {
  describe("paths.resolve, isWithin and names", () => {
    const { paths } = linux({ variables: {}, homeDirectory, userId: 1000, groupId: 1000 });

    it("finds a path inside a folder by its exact case, and never a sibling that shares a prefix", () => {
      expect(paths.isWithin("/home/office/.ssh/id", "/home/office/.ssh")).toBe(true);
      expect(paths.isWithin("/home/office/.SSH/id", "/home/office/.ssh")).toBe(false);
      expect(paths.isWithin("/home/office/.sshx", "/home/office/.ssh")).toBe(false);
    });
  });

  it("keeps secrets in the home directory and $XDG_CONFIG_HOME", () => {
    const { secretPaths } = linux({
      variables: { XDG_CONFIG_HOME: "/config" },
      homeDirectory,
      userId: 1000,
      groupId: 1000,
    });

    expect(secretPaths).toEqual(
      expect.arrayContaining([
        "/home/office/.ssh",
        "/home/office/.claude/.credentials.json",
        "/config/gh",
        "/home/office/.aws",
        "/config/google-chrome",
        "/home/office/.mozilla/firefox",
      ]),
    );
  });

  it("puts a local socket in the temporary folder, and quotes a hook's words for bash", () => {
    const system = linux({
      variables: { TMPDIR: "/run/tmp" },
      homeDirectory,
      userId: 1000,
      groupId: 1000,
    });

    expect(system.localSocketPath("office-gemini-1")).toBe("/run/tmp/office-gemini-1.sock");
    expect(system.nodeScriptHookCommand("/srv/relay.js", ["hook", "/data/it's.json"])).toBe(
      `'${process.execPath}' '/srv/relay.js' 'hook' '/data/it'\\''s.json'`,
    );
  });

  describe("the diagnostic report", () => {
    const report = process.report as typeof process.report & { excludeNetwork: boolean };

    afterEach(() => {
      vi.restoreAllMocks();
      report.excludeNetwork = true;
    });

    it("leaves out the network, whoever takes it, once the module is loaded", async () => {
      report.excludeNetwork = false;

      await freshLinux("network");

      expect(report.excludeNetwork).toBe(true);
      expect(report.getReport()).not.toHaveProperty("header.networkInterfaces");
    });

    it.each([
      {
        library: "glibc",
        header: { glibcVersionRuntime: "2.41" },
        builds: [`linux-${process.arch}/claude`, `linux-${process.arch}-musl/claude`],
      },
      {
        library: "musl",
        header: {},
        builds: [`linux-${process.arch}-musl/claude`, `linux-${process.arch}/claude`],
      },
    ])(
      "is taken once however often the Claude Code builds are read, $library's first",
      async ({ library, header, builds }) => {
        const getReport = vi.spyOn(process.report, "getReport").mockReturnValue({ header });
        const claudeCodeBinaries = await freshLinux(library);

        expect([claudeCodeBinaries(), claudeCodeBinaries()]).toEqual([builds, builds]);
        expect(getReport).toHaveBeenCalledTimes(1);
      },
    );
  });
});
