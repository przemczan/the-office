import type { Reporter, TestCase } from "vitest/node";

/**
 * Names every test that passed only on a retry (`--retry=1` in `npm run test` and `test:full`), so
 * a flaky test never hides behind the green run, with what failed in its earlier attempt: vitest
 * keeps those errors on the test, and the default reporter prints them nowhere.
 */
export default class RetriedTestsReporter implements Reporter {
  private readonly retried: string[] = [];

  onTestCaseResult(testCase: TestCase): void {
    if (!testCase.diagnostic()?.flaky) return;
    const failures = (testCase.result().errors ?? []).map((error) =>
      `    ${[error.stack ?? error.message, error.diff].filter(Boolean).join("\n")}`.replaceAll(
        "\n",
        "\n    ",
      ),
    );
    this.retried.push(
      [`${testCase.module.moduleId}: ${testCase.fullName}`, ...failures].join("\n"),
    );
  }

  onTestRunEnd(): void {
    if (this.retried.length === 0) return;
    console.warn(`\nPassed only on a retry (flaky), fix these:\n  ${this.retried.join("\n  ")}`);
  }
}
