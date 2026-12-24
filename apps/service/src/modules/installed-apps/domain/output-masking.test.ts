import { describe, expect, it } from "vitest";
import {
  hideSecretLookalikes,
  hideTexts,
  withoutStartOfText,
  lineWithSecret,
  newestPart,
  printable,
} from "./output-masking.js";

describe("masking a Server's output", () => {
  it("leaves out an end that may be the start of a text of several lines", () => {
    const texts = [
      { id: "1", name: "certificate", value: "one\r\ntwo\r\nthree" },
      { id: "2", name: "word", value: "ready" },
    ];
    expect(withoutStartOfText("Reading it: one\ntwo\n", texts)).toBe("Reading it: ");
    expect(withoutStartOfText("one\ntwo\nfour\n", texts)).toBe("one\ntwo\nfour\n");
    expect(withoutStartOfText("rea", texts)).toBe("rea");
  });

  it.each([
    ["DB_PASSWORD=hunter22 next", "DB_PASSWORD=[hidden] next"],
    ['{"api_key": "a b\\"c", "port": 1}', '{"api_key": [hidden], "port": 1}'],
    [
      String.raw`"{\"token\":\"a b\\\"c\",\"port\":1}"`,
      String.raw`"{\"token\":[hidden],\"port\":1}"`,
    ],
    ['{"password": "cut off he', '{"password": [hidden]'],
    [String.raw`\"token\":\"[secret MQTT]\"`, String.raw`\"token\":\"[secret MQTT]\"`],
    ["Authorization: Bearer abc.def", "Authorization: [hidden]"],
    ["Set-Cookie: session=abc; Path=/", "Set-Cookie: [hidden]"],
    ["postgres://app:p@ss@db:5432/app", "postgres://app:[hidden]@db:5432/app"],
    ["postgres://app:[p]ss@db:5432/app", "postgres://app:[hidden]@db:5432/app"],
    ["postgres://app:[secret DB]@db:5432/app", "postgres://app:[secret DB]@db:5432/app"],
    [
      "a\n-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----\nb",
      "a\n[hidden]\nb",
    ],
    ["-----BEGIN PRIVATE KEY-----\nabc", "[hidden]"],
    ["token=[secret DEPLOY_TOKEN]", "token=[secret DEPLOY_TOKEN]"],
    ["http://127.0.0.1:8470/api tokens used 5", "http://127.0.0.1:8470/api tokens used 5"],
  ])("hides what looks like a secret in %j", (output, masked) => {
    expect(hideSecretLookalikes(output)).toBe(masked);
  });

  it("hides the Texts to hide, the longest first", () => {
    const texts = [
      { id: "1", name: "short", value: "abcdef" },
      { id: "2", name: "long", value: "abcdefgh" },
    ];
    expect(hideTexts("x abcdefgh abcdef", texts)).toBe("x [hidden] [hidden]");
  });

  it("takes out colours, so none cuts a secret in two", () => {
    expect(printable("a\u001B[31mb\u001B[0m\r\nc\u0000")).toBe("ab\nc");
  });

  it("reads a long output without stalling", () => {
    const long = "a".repeat(4 * 1024 * 1024);
    const startedAt = performance.now();
    expect(hideSecretLookalikes(printable(long))).toBe(long);
    expect(performance.now() - startedAt).toBeLessThan(5_000);
  });

  it("names the line that looks like a secret", () => {
    expect(lineWithSecret("# Paths\n/opt/app\npassword: hunter22")).toBe(3);
    expect(lineWithSecret("Ask for the password.")).toBeUndefined();
  });

  it("keeps the newest part, from the start of a line", () => {
    expect(newestPart("one\ntwo\nthree\n", 11)).toEqual({ output: "two\nthree\n", cutBytes: 4 });
    expect(newestPart("ąąą", 3)).toEqual({ output: "ą", cutBytes: 4 });
    expect(newestPart("one", 3)).toEqual({ output: "one", cutBytes: 0 });
  });
});
