function element(tag, properties = {}, ...children) {
  const { label, ...own } = properties;
  const made = Object.assign(document.createElement(tag), own);
  if (label) made.setAttribute("aria-label", label);
  made.append(...children.filter((child) => child !== null));
  return made;
}

const HEALTH = { healthy: "Healthy", unhealthy: "Unhealthy", "not-known": "Health not known" };
const MARKS = { production: "Production", test: "Test" };

export function showApps(list, apps, openTask) {
  const focused = document.activeElement?.getAttribute("aria-label");
  list.replaceChildren(...apps.map((app) => appCard(app, openTask)));
  [...list.querySelectorAll("button")]
    .find((button) => button.getAttribute("aria-label") === focused)
    ?.focus();
}

function appCard({ name, projectName, mark, last, problems }, openTask) {
  return element(
    "section",
    { className: "card", label: name },
    element(
      "div",
      {},
      element("h2", {}, name),
      element("small", { className: "quiet" }, `${projectName} · ${MARKS[mark]}`),
    ),
    ...standing(last),
    problems.length === 0
      ? element("p", { className: "quiet" }, last ? "No problem found." : "Not checked yet.")
      : element("ul", {}, ...problems.map((problem) => problemRow(problem, openTask))),
  );
}

function standing(last) {
  if (!last) return [];
  const { health, version, readAt, notes } = last;
  const words = [
    HEALTH[health],
    version && `version ${version}`,
    readAt && `checked ${new Date(readAt).toLocaleString()}`,
  ].filter(Boolean);
  return [
    ...(words.length === 0
      ? []
      : [element("p", { className: health === "unhealthy" ? "problem" : "" }, words.join(" · "))]),
    ...notes.map((note) => element("p", { className: "problem" }, note)),
  ];
}

function problemRow(problem, openTask) {
  const { words, seenAt, task } = problem;
  return element(
    "li",
    { className: "row" },
    element(
      "div",
      {},
      words,
      element(
        "small",
        { className: "quiet" },
        `Last seen ${new Date(seenAt).toLocaleString()}. ${outcomeWords(problem)}`,
      ),
    ),
    task
      ? element(
          "button",
          { type: "button", label: `Open the Task: ${words}`, onclick: () => openTask(task) },
          "Open the Task",
        )
      : null,
  );
}

function outcomeWords({ task, declined, waiting, claim, refusal }) {
  if (task) return "";
  if (declined) return "You chose to have no Task.";
  if (waiting) return "Its Task waits for your answer.";
  if (claim) return "Its Task is being made.";
  return refusal ? `No Task yet: ${refusal}` : "No Task yet: the next check makes it.";
}
