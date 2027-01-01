const focusableSelector =
  "button, input, select, textarea, summary, a[href], [tabindex]";

export function handleDialogKey(event, close) {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== "Tab") return;
  const dialog = event.currentTarget;
  const focusable = Array.from(
    dialog.querySelectorAll(focusableSelector),
  ).filter(
    (field) =>
      field.tabIndex >= 0 &&
      !field.matches(":disabled") &&
      field.getClientRects().length &&
      getComputedStyle(field).visibility === "visible",
  );
  const index = focusable.indexOf(document.activeElement);
  if (
    index < 0 ||
    (event.shiftKey && index === 0) ||
    (!event.shiftKey && index === focusable.length - 1)
  ) {
    event.preventDefault();
    const target = event.shiftKey ? focusable.at(-1) : focusable[0];
    (target || dialog).focus();
  }
}
