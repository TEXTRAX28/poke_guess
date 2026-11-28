export function install(group, api, after) {
  if (!group?.isConnected || group.querySelector("#reset-today")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "reset-today";
  button.className = "key quiet";
  button.textContent = "RESET TODAY";
  group.append(button);
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await api("/api/v1/dev/reset-today", {});
      await after("day");
    } catch (error) { button.textContent = error.message; button.disabled = false; }
  });
}
