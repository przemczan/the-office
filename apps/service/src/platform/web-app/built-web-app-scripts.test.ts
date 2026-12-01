import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Module } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication, type TestApplication } from "../../../test/test-application.js";
import {
  ANOTHER_SIGNED_IN_FOR_TESTS,
  SIGNED_IN_FOR_TESTS,
  signedInAs,
} from "../http/signed-in-requests.fixtures.js";
import { PageScriptAllowance } from "./page-script-allowance.js";
import { webAppContentSecurityPolicy } from "./web-app-policy.js";
import { WebAppModule } from "./web-app.module.js";

class OneDeviceAllowed extends PageScriptAllowance {
  asked: string[] = [];
  anyDeviceAllowed(): boolean {
    return true;
  }
  allowsEvalOn(signedInDeviceId: string): boolean {
    this.asked.push(signedInDeviceId);
    return signedInDeviceId === SIGNED_IN_FOR_TESTS.signedInDeviceId;
  }
}
const allowance = new OneDeviceAllowed();

@Module({
  providers: [{ provide: OneDeviceAllowed, useValue: allowance }],
  exports: [OneDeviceAllowed],
})
class AllowanceModule {}

const scriptSources = (policy: string): string | undefined =>
  policy.split("; ").find((directive) => directive.startsWith("script-src"));

describe("webAppContentSecurityPolicy", () => {
  it("allows eval only when asked to", () => {
    expect(scriptSources(webAppContentSecurityPolicy(["'sha256-x'"], "localhost:1"))).toBe(
      "script-src 'self' 'sha256-x'",
    );
    const allowed = webAppContentSecurityPolicy(["'sha256-x'"], "localhost:1", [], true);
    expect(scriptSources(allowed)).toBe("script-src 'self' 'unsafe-eval' 'sha256-x'");
    expect(allowed.replace("'unsafe-eval' ", "")).toBe(
      webAppContentSecurityPolicy(["'sha256-x'"], "localhost:1"),
    );
  });
});

describe("the built web app's script allowance", () => {
  let directory: string;
  let service: TestApplication;

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "office-web-app-scripts-"));
    await mkdir(path.join(directory, "dist", "assets"), { recursive: true });
    await writeFile(path.join(directory, "dist", "index.html"), "<!doctype html><title>x</title>");
    await writeFile(path.join(directory, "dist", "assets", "index.js"), "1;");
    service = await startTestApplication({
      imports: [
        WebAppModule.register({
          directory,
          source: "built",
          pageScriptAllowance: { imports: [AllowanceModule], provider: OneDeviceAllowed },
        }),
      ],
    });
  });

  afterAll(async () => {
    await service?.app.close();
    await rm(directory, { recursive: true, force: true });
  });

  const policyOf = async (requestPath: string, headers: Record<string, string> = {}) =>
    (await fetch(`${service.url}${requestPath}`, { headers })).headers.get(
      "content-security-policy",
    ) ?? "";

  it("gives 'unsafe-eval' to an app address of the allowed device alone", async () => {
    expect(await policyOf("/")).toContain("'unsafe-eval'");
    expect(await policyOf("/work")).toContain("'unsafe-eval'");
    expect(await policyOf("/", signedInAs(ANOTHER_SIGNED_IN_FOR_TESTS))).not.toContain(
      "'unsafe-eval'",
    );
  });

  it("asks nothing for the files the page loads", async () => {
    allowance.asked.length = 0;
    expect(await policyOf("/assets/index.js")).not.toContain("'unsafe-eval'");
    expect(allowance.asked).toEqual([]);
  });
});
