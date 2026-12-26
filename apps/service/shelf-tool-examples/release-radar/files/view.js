import { versionOf } from "./releases.js";

function element(tag, properties = {}, ...children) {
  const { data = {}, label, ...own } = properties;
  const made = Object.assign(document.createElement(tag), own);
  Object.assign(made.dataset, data);
  if (label) made.setAttribute("aria-label", label);
  made.append(...children.filter((child) => child !== null));
  return made;
}

const dayOf = (at) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/**
 * Shows every repository. Only a card whose content changed is drawn anew, with the focus put back
 * where it was, or on the card's heading when what had it is gone.
 */
export function showRepositories(list, cards, actions) {
  const shown = new Map([...list.children].map((card) => [card.dataset.key, card]));
  const { focus } = document.activeElement?.dataset ?? {};
  const focusedKey = document.activeElement?.closest?.(".card")?.dataset.key;
  const drawn = cards.map((card) => {
    const content = JSON.stringify(card);
    const before = shown.get(card.key);
    return before?.dataset.content === content ? before : cardOf(card, content, before, actions);
  });
  if (
    drawn.length === list.children.length &&
    drawn.every((card, at) => card === list.children[at])
  ) {
    return;
  }
  list.replaceChildren(...drawn);
  const focused = drawn.find(({ dataset }) => dataset.key === focusedKey);
  const target = [...(focused?.querySelectorAll("[data-focus]") ?? [])].find(
    ({ dataset, disabled }) => dataset.focus === focus && !disabled,
  );
  (target ?? focused?.querySelector("h2"))?.focus();
}

function cardOf(card, content, before, actions) {
  const { key, name, open, tickedOff, problem } = card;
  return element(
    "section",
    { className: "card", label: name, data: { key, content } },
    element(
      "div",
      { className: "row" },
      element("h2", { tabIndex: -1 }, name),
      projectField(card, actions),
      element(
        "button",
        {
          type: "button",
          label: `Unfollow ${name}`,
          data: { focus: "unfollow" },
          onclick: () => actions.unfollow(key),
        },
        "Unfollow",
      ),
    ),
    problem ? element("p", { className: "problem" }, problem) : null,
    open.length === 0
      ? element("p", { className: "quiet" }, card.hasReleases ? "Nothing new." : "No releases yet.")
      : element("ul", {}, ...open.map((release) => openRelease(card, release, actions))),
    tickedOff.length === 0
      ? null
      : element(
          "details",
          { open: before?.querySelector("details")?.open ?? false },
          element("summary", { data: { focus: "ticked-off" } }, `Ticked off (${tickedOff.length})`),
          element("ul", {}, ...tickedOff.map((release) => tickedRelease(card, release, actions))),
        ),
  );
}

function projectField({ key, name, project, projects }, actions) {
  if (projects.length === 0) return element("span", { className: "quiet" }, "No Project to pick");
  const options = projects.map(({ id, name: words }) =>
    element("option", { value: id, selected: id === project }, words),
  );
  return element(
    "select",
    {
      label: `Project for ${name}'s updates`,
      data: { focus: "project" },
      onchange: ({ target }) => actions.chooseProject(key, target.value || null),
    },
    element("option", { value: "" }, "Choose a Project"),
    ...options,
  );
}

function releaseRow(release, words, ...buttons) {
  const { tag, publishedAt, address, isNew } = release;
  const link = element(
    "a",
    {
      href: address,
      data: { focus: `notes ${tag}` },
      onclick: (event) => {
        event.preventDefault();
        office.openLink(address);
      },
    },
    versionOf(tag),
  );
  return element(
    "li",
    { className: "release row", data: { tag } },
    element(
      "div",
      { className: "release-words" },
      link,
      ...(isNew ? [" ", element("span", { className: "new" }, "New")] : []),
      element("small", {}, words ?? `Released on ${dayOf(publishedAt)}`),
    ),
    ...buttons,
  );
}

function releaseButton(words, { tag }, focus, onclick, properties = {}) {
  return element(
    "button",
    {
      type: "button",
      label: `${words}: ${versionOf(tag)}`,
      data: { focus: `${focus} ${tag}` },
      onclick,
      ...properties,
    },
    words,
  );
}

function openRelease({ key, project }, release, actions) {
  const { tag, taskTitle, isBusy } = release;
  const tick = releaseButton("Tick off", release, "tick", () => actions.tickOff(key, tag));
  if (taskTitle) return releaseRow(release, `Task made: ${taskTitle}`, tick);
  const make = releaseButton("Make the Task", release, "make", () => actions.makeTask(key, tag), {
    className: "primary",
    disabled: isBusy || project === null,
    title: project === null ? "An update Task needs a Project" : "",
  });
  return releaseRow(release, undefined, make, tick);
}

function tickedRelease({ key }, release, actions) {
  const back = releaseButton("Put back", release, "tick", () => actions.putBack(key, release.tag));
  return releaseRow(release, `Ticked off on ${dayOf(release.tickedAt)}`, back);
}
