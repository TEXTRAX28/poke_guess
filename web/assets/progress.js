import { $, api, key } from "./battle-client.js";
import { account, development } from "./account.js";

export function progressMarkup() {
  return '<fieldset class="progress-group"><legend>Progress</legend><div class="button-row">' +
    key("save-progress","Get recovery code") + key("restore-progress","Restore progress") +
    key("reset-progress","Reset game","quiet") + key("delete-progress","Delete my data","quiet") +
    '</div></fieldset>';
}

function progressDialog(open, back) {
  function modal(title, content) {
    open(title, content + '<p id="progress-error" role="alert"></p>');
  }
  function cancel() {
    $("#cancel-progress").onclick = back;
    $("#cancel-progress").focus();
  }
  function buttons(label) {
    return '<div class="button-row">' + key("cancel-progress","Cancel","quiet") +
      key("confirm-progress", label, "hot") + '</div>';
  }
  function bind(fn) {
    const button = $("#confirm-progress");
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try { await fn(button); }
      catch (e) { if (button.isConnected) $("#progress-error").textContent = e.message; }
      finally { if (button.isConnected) button.disabled = false; }
    };
  }
  return { modal, cancel, buttons, bind };
}

export function showRecoveryCode(open, back, announce, issued = () => {}) {
  const {modal, cancel, buttons, bind} = progressDialog(open, back);
  modal("Get recovery code", '<p>Your progress saves automatically. Use a private code to open this trainer on another device. Generating a new code replaces your previous one.</p>' + buttons("Generate code"));
  cancel();
  bind(async button => {
    const {code} = await api("/api/v1/me/recovery-code", {});
    if (!button.isConnected || !button.closest("dialog[open]")) return;
    issued();
    modal("Your recovery code", '<p>This code is shown once. Keep it private. Anyone with it can access your progress.</p><label class="field-stack" for="save-code">Recovery code<input class="field-input" id="save-code" readonly></label><div class="button-row">' +
      key("copy-code", "Copy code","hot") + key("code-done","Done","quiet") + '</div>');
    const input = $("#save-code");
    input.value = code;
    $("#copy-code").onclick = async () => {
      let copied = false;
      try { await navigator.clipboard.writeText(code); copied = true; } catch {}
      if (!copied) {
        input.focus(); input.select();
        try { copied = document.execCommand("copy"); } catch {}
      }
      if (copied) { $("#copy-code").textContent = "COPIED"; announce("Recovery code copied."); }
      else $("#progress-error").textContent = "Your code is selected. Copy it with your device’s copy command.";
    };
    $("#code-done").onclick = back;
    $("#copy-code").focus();
  });
}

export function setupProgress(open, back, after, announce) {
  const {modal, cancel, buttons, bind} = progressDialog(open, back);
  $("#save-progress").onclick = () => showRecoveryCode(open, back, announce);
  $("#restore-progress").onclick = () => {
    modal("Restore progress", "<p>This device's current progress will be replaced.</p>" + buttons("Continue"));
    cancel();
    bind(() => {
      modal("Enter recovery code", '<label class="field-stack" for="restore-code">Recovery code<input id="restore-code" class="field-input" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="64"></label>' + buttons("Restore"));
      cancel();
      $("#restore-code").focus();
      bind(async () => {
        const restored = await account("session/restore", {code: $("#restore-code").value.trim()});
        await after("restored", restored);
      });
      $("#restore-code").onkeydown = e => { if (e.key === "Enter") $("#confirm-progress").click(); };
    });
  };
  $("#reset-progress").onclick = () => {
    modal("Reset game?", "<p>Erase your name, partners, evolutions, Pokédex and saved battles? Today's finished battles stay finished.</p>" + buttons("Erase"));
    cancel();
    bind(async () => { const blank = await account("me/reset", {}); await after("reset", blank); });
  };
  $("#delete-progress").onclick = () => {
    modal("Delete my data?", "<p>This permanently deletes this trainer, recovery code and stored game data.</p>" + buttons("Continue"));
    cancel();
    bind(() => {
      modal("Confirm deletion", '<label class="field-stack" for="delete-confirmation">Type DELETE to erase this account<input class="field-input" id="delete-confirmation" autocomplete="off" spellcheck="false"></label>' + buttons("Delete my data"));
      cancel();
      const button = $("#confirm-progress");
      button.disabled = true;
      $("#delete-confirmation").oninput = e => { button.disabled = e.target.value !== "DELETE"; };
      bind(async () => {
        await api("/api/v1/me", {confirmation: $("#delete-confirmation").value}, "DELETE");
        await after("deleted");
      });
    });
  };
  if (development) {
    const location = "/dev/controls.js";
    import(location).then(module => module.install($(".progress-group"), api, after)).catch(() => {});
  }
}
