import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { BACKGROUND_IMAGE, containerArguments } from "./docker-background-containers.js";

const LABELS = { "office.managed": "true", "office.instance": "abc" };

describe("a background run's container", () => {
  it("has no network, no rights, nothing of the workstation, and hard limits", () => {
    const given = containerArguments("office-background-1", "1", LABELS);

    expect(given).toEqual(
      expect.arrayContaining([
        "--rm",
        "--network=none",
        "--ipc=none",
        "--read-only",
        "--user=65534:65534",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--memory=256m",
        "--memory-swap=256m",
        "--cpus=1",
        "--pids-limit=64",
        "--log-driver=none",
        "--label=office.instance=abc",
        "--label=office.background-run=1",
      ]),
    );
    expect(
      given.filter((each) => /^(-v|--volume|--mount|--privileged|--device)/.test(each)),
    ).toEqual([]);
    // Each variable but the office's clock is an empty one, over what the docker CLI would set.
    const clock = `--env=TZ=${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
    expect(given).toContain(clock);
    for (const variable of given.filter((each) => each.startsWith("--env") && each !== clock)) {
      expect(variable).toMatch(/^--env=\w+=$/);
    }
  });

  it("ends by itself when The Office went without ending it", () => {
    const given = containerArguments("office-background-1", "1", LABELS);

    expect(given).toContain("--entrypoint=timeout");
    const image = given.indexOf(BACKGROUND_IMAGE);
    expect(given.slice(image + 1, image + 4)).toEqual(["--signal=KILL", "120", "node"]);
  });

  it("starts from the image The Office's own is built from", async () => {
    const dockerfile = await readFile(
      new URL("../../../../../../../Dockerfile", import.meta.url),
      "utf8",
    );

    expect(dockerfile).toContain(`FROM ${BACKGROUND_IMAGE}`);
  });
});
