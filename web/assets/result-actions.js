// Browsers can deny async clipboard access even when the button received a trusted gesture.
export function bindResultCopy(button, text, openDialog, announce) {
  let reset;
  const original = Array.from(button.childNodes);
  function selectText(field) {
    field.focus({ preventScroll: true });
    field.select();
    field.setSelectionRange(0, field.value.length);
  }
  function legacyCopy() {
    const previous = document.activeElement;
    const field = document.createElement("textarea");
    field.className = "clipboard-buffer";
    field.readOnly = true;
    field.value = text;
    document.body.append(field);
    try {
      selectText(field);
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    }
  }
  button.onclick = async () => {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch { /* Try the local selection API below. */ }
    }
    if (!copied) copied = legacyCopy();
    if (!button.isConnected) return;
    if (copied) {
      button.textContent = "COPIED";
      announce("Result copied.");
      clearTimeout(reset);
      reset = window.setTimeout(() => button.replaceChildren(...original), 1500);
      return;
    }
    openDialog("Copy result", '<label class="field-stack" for="copy-caption">Result text<textarea id="copy-caption" class="field-input" readonly></textarea></label>');
    const field = /** @type {HTMLTextAreaElement} */ (document.querySelector("#copy-caption"));
    field.value = text;
    selectText(field);
  };
}
