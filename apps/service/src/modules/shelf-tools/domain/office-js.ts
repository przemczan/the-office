/**
 * `office.js`, the tool's way to The Office (spec §2.19, "The way in"), as a script or a module:
 * it sets `globalThis.office`. The browser's clipboard is closed to a page of no origin, so `copy`
 * copies a field's selection, which works on a press alone.
 */
export const OFFICE_JS = `(() => {
  const copy = (text) => {
    const field = document.createElement("textarea");
    const focused = document.activeElement;
    field.value = String(text);
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    if (focused instanceof HTMLElement) focused.focus();
    return copied;
  };
  globalThis.office = Object.freeze({ copy });
})();
`;
