import { dayWords } from "./days.js";

// No answer by now may mean none will come, as when Runs in the background was off meanwhile.
const ASK_AGAIN_MS = 60 * 60 * 1000;

function element(tag, properties = {}, ...children) {
  const { label, ...own } = properties;
  const made = Object.assign(document.createElement(tag), own);
  if (label) made.setAttribute("aria-label", label);
  made.append(...children.filter((child) => child !== null));
  return made;
}

export function showPeople(select, people, chosen) {
  select.replaceChildren(
    ...(people.length === 0 ? [element("option", { value: "" }, "Nobody can be asked now")] : []),
    ...people.map(({ id, name }) =>
      element("option", { value: id, selected: id === chosen }, name),
    ),
  );
  select.disabled = people.length === 0;
}

export function showReports(list, reports, actions) {
  const focused = document.activeElement?.getAttribute("aria-label");
  list.replaceChildren(...reports.map((report) => reportRow(report, actions)));
  [...list.querySelectorAll("button")]
    .find((button) => button.getAttribute("aria-label") === focused)
    ?.focus();
}

function reportRow(report, actions) {
  const { day } = report;
  const { words, isProblem = false, action } = standing(report, actions);
  return element(
    "li",
    { className: "row" },
    element(
      "div",
      { className: "report-words" },
      dayWords(day),
      element("small", { className: isProblem ? "problem" : "quiet" }, words),
    ),
    action
      ? element(
          "button",
          {
            type: "button",
            label: `${action.words}: ${dayWords(day)}`,
            onclick: ({ currentTarget }) => action.press(currentTarget),
          },
          action.words,
        )
      : null,
  );
}

/** How a report stands, in words, and what can be done with it. */
function standing({ day, state, path, problem, personName, askedAt }, actions) {
  const askAgain = { words: "Ask again", press: (button) => actions.askAgain(day, button) };
  switch (state) {
    case "nothing":
      return { words: "No Task was created, Done or Dropped." };
    case "asked":
      return Date.now() - Date.parse(askedAt) < ASK_AGAIN_MS
        ? { words: `${personName} was asked. The answer is saved in the background.` }
        : {
            words: `${personName} was asked, and no answer came. It is saved only while Runs in the background is allowed.`,
            action: askAgain,
          };
    case "not-asked":
      return { words: problem, isProblem: true, action: askAgain };
    case "answered":
      return {
        words: problem ? `The report isn't saved as a document yet: ${problem}` : "Being saved.",
        isProblem: Boolean(problem),
        action: { words: "Save it again", press: (button) => actions.save(day, button) },
      };
    case "ready":
      return { words: path, action: { words: "Open", press: () => actions.open(path) } };
  }
}
