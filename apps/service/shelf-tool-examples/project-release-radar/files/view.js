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

/** Fills the select with the Projects not followed yet, keeping what was chosen. */
export function showProjectsToFollow(form, projects) {
  const select = form.project;
  const names = JSON.stringify(projects);
  if (select.dataset.content === names) return;
  const chosen = select.value;
  select.dataset.content = names;
  select.replaceChildren(
    element(
      "option",
      { value: "" },
      projects.length === 0 ? "No Project to pick" : "Choose a Project",
    ),
    ...projects.map(({ id, name }) => element("option", { value: id }, name)),
  );
  select.value = projects.some(({ id }) => id === chosen) ? chosen : "";
}

/**
 * Shows every Project followed. Only a card whose content changed is drawn anew, with the focus put back
 * where it was, or on the card's heading when what had it is gone.
 */
export function showProjects(list, cards, actions) {
  const shown = new Map([...list.children].map((card) => [card.dataset.project, card]));
  const { focus } = document.activeElement?.dataset ?? {};
  const focusedProject = document.activeElement?.closest?.(".card")?.dataset.project;
  const drawn = cards.map((card) => {
    const content = JSON.stringify(card);
    const before = shown.get(card.id);
    return before?.dataset.content === content ? before : cardOf(card, content, before, actions);
  });
  if (
    drawn.length === list.children.length &&
    drawn.every((card, at) => card === list.children[at])
  ) {
    return;
  }
  list.replaceChildren(...drawn);
  const focused = drawn.find(({ dataset }) => dataset.project === focusedProject);
  const target = [...(focused?.querySelectorAll("[data-focus]") ?? [])].find(
    ({ dataset, disabled }) => dataset.focus === focus && !disabled,
  );
  (target ?? focused?.querySelector("h2"))?.focus();
}

function cardOf(card, content, before, actions) {
  const { id, name, apps, open, tickedOff, problem } = card;
  return element(
    "section",
    { className: "card", label: name, data: { project: id, content } },
    element(
      "div",
      { className: "row" },
      element("h2", { tabIndex: -1 }, name),
      element(
        "button",
        {
          type: "button",
          label: `Unfollow ${name}`,
          data: { focus: "unfollow" },
          onclick: () => actions.unfollow(id),
        },
        "Unfollow",
      ),
    ),
    ...apps.map(appLine),
    problem ? element("p", { className: "problem" }, problem) : null,
    open.length === 0
      ? element("p", { className: "quiet" }, card.hasReleases ? "Nothing new." : "No releases yet.")
      : element("ul", {}, ...open.map((release) => openRelease(id, release, actions))),
    tickedOff.length === 0
      ? null
      : element(
          "details",
          { open: before?.querySelector("details")?.open ?? false },
          element("summary", { data: { focus: "ticked-off" } }, `Ticked off (${tickedOff.length})`),
          element("ul", {}, ...tickedOff.map((release) => tickedRelease(id, release, actions))),
        ),
  );
}

const MARKS = { production: "Production", test: "Test" };

function appLine({ name, mark, version, readAt, problem }) {
  const app = `${name} (${MARKS[mark]})`;
  if (problem) return element("p", { className: "problem" }, `${app}: ${problem}`);
  const runs = version === null ? "doesn't tell its version" : `runs ${versionOf(version)}`;
  return element(
    "p",
    {},
    `${app} ${runs} `,
    element("small", {}, `read ${new Date(readAt).toLocaleString()}`),
  );
}

function releaseRow(release, words, button) {
  const { tag, address, isNew } = release;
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
      element("small", {}, words),
    ),
    button,
  );
}

function releaseButton(words, { tag }, onclick) {
  return element(
    "button",
    {
      type: "button",
      label: `${words}: ${versionOf(tag)}`,
      data: { focus: `tick ${tag}` },
      onclick,
    },
    words,
  );
}

function openRelease(id, release, actions) {
  const tick = releaseButton("Tick off", release, () => actions.tickOff(id, release.tag));
  return releaseRow(release, `Released on ${dayOf(release.publishedAt)}`, tick);
}

function tickedRelease(id, release, actions) {
  const back = releaseButton("Put back", release, () => actions.putBack(id, release.tag));
  return releaseRow(release, `Ticked off on ${dayOf(release.tickedAt)}`, back);
}
