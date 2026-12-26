import { describe, expect, it } from "vitest";
import { scriptInHtmlProblems } from "./scripts-in-html.js";

const problemsIn = (html: string, path = "index.html") =>
  scriptInHtmlProblems([{ path, content: new TextEncoder().encode(html), fetchedFrom: null }]);
const filled = (part: string) => part.repeat(Math.ceil((2 * 1024 * 1024) / part.length));

describe("scripts inside a tool's HTML", () => {
  it.each([
    ["<script>go()</script>", "a script written inside it"],
    ["<SCRIPT type=module data-src='a.js'>go()</SCRIPT>", "a script written inside it"],
    [`<script type="importmap">{}</script>`, "a script written inside it"],
    ["<p title='>' onclick = go()>", "the attribute onclick"],
    ["<img src=x/onerror=y ONERROR=go()>", "the attribute onerror"],
    ["<script src='a.js' onload='go()'></script>", "the attribute onload"],
    ["<a href=' JavaScript:go()'>", "a javascript: address"],
  ])("are found: %s", (html, what) => {
    expect(problemsIn(html)).toEqual([expect.stringContaining(`index.html has ${what}, and `)]);
  });

  it.each([
    `<script src="office.js"></script><script type="module" src="main.js"></script>`,
    `<script type="application/json">{ "a": "<p onclick=x>" }</script>`,
    "<!-- <script>go()</script> --><p>onclick = 1 < 2</p>",
    "<textarea><p onclick=go()></textarea><style>p > a {}</style><title><script></title>",
    `<p data-onclick="x" title="onclick=go()">`,
  ])("are not made out of %s", (html) => {
    expect(problemsIn(html)).toEqual([]);
  });

  it("names a file once for each kind, and no file but HTML", () => {
    expect(problemsIn("<script>a</script><script>b</script>")).toHaveLength(1);
    expect(problemsIn("<script>a</script>", "words.js")).toEqual([]);
  });

  it.each(["<!--", "<a", "<a ", `<a b="`, "<script>", "<a =", " ", "<a / "])(
    "are looked for in a large file of %j without holding The Office up",
    { timeout: 5_000 },
    (part) => {
      expect(problemsIn(filled(part)).length).toBeLessThan(2);
      expect(problemsIn(`<a ${filled(part)}`).length).toBeLessThan(2);
    },
  );
});
