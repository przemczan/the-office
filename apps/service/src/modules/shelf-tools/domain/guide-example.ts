/** The guide's worked example: a small tool of four files, which The Office's own checks accept. */
export const GUIDE_EXAMPLE: readonly { readonly path: string; readonly text: string }[] = [
  {
    path: "tool.json",
    text: `{ "format": 1, "page": "index.html" }
`,
  },
  {
    path: "index.html",
    text: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Tip splitter</title>
    <link rel="stylesheet" href="office.css" />
    <script src="office.js"></script>
    <script type="module" src="main.js"></script>
  </head>
  <body>
    <form id="bill">
      <label>Bill <input name="total" type="number" min="0" step="0.01" value="80" /></label>
      <label>People <input name="people" type="number" min="1" value="4" /></label>
    </form>
    <p>Each pays <strong id="each"></strong></p>
    <p id="problem" role="status"></p>
    <button id="copy" type="button">Copy</button>
    <button id="save" type="button">Save as CSV</button>
  </body>
</html>
`,
  },
  {
    path: "split.js",
    text: `export const split = (total, people) => (total / people).toFixed(2);
`,
  },
  {
    path: "main.js",
    text: `import { split } from "./split.js";

const form = document.querySelector("#bill");
const each = document.querySelector("#each");

const show = () => {
  each.textContent = split(Number(form.total.value), Number(form.people.value) || 1);
};
const readPeople = async () => {
  form.people.value = (await office.data.get("people")) ?? 4;
  show();
};
const say = (problem) => {
  document.querySelector("#problem").textContent = problem.message;
};

form.addEventListener("input", show);
form.people.addEventListener("change", () => {
  office.data.set("people", form.people.value).catch(say);
});
form.addEventListener("submit", (event) => event.preventDefault());
office.data.onChange(() => readPeople().catch(say));
show();
readPeople().catch(say);

document.querySelector("#copy").addEventListener("click", () => office.copy(each.textContent));

document.querySelector("#save").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["each\\n" + each.textContent], { type: "text/csv" }));
  link.download = "split.csv";
  link.click();
  URL.revokeObjectURL(link.href);
});
`,
  },
];
