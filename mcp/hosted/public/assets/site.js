// Copy buttons, the slip's held/passed flip, docs anchors from the old single-page docs.
const copyText = async (text, button) => {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    button.dataset.done = "";
  } catch {
    button.textContent = "Select and copy";
  }
  setTimeout(() => { button.textContent = "Copy"; delete button.dataset.done; }, 2200);
};

for (const box of document.querySelectorAll("[data-copy]")) {
  const code = box.querySelector("pre");
  if (!code || !navigator.clipboard) continue;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy";
  button.textContent = "Copy";
  button.setAttribute("aria-label", "Copy " + (box.querySelector(".lab")?.textContent || "code"));
  button.addEventListener("click", () => copyText(code.textContent, button));
  box.append(button);
}

const slip = document.querySelector(".slip");
const flip = slip?.querySelector(".flip");
if (slip && flip) {
  const land = () => {
    for (const stamp of slip.querySelectorAll(".stamp")) {
      stamp.classList.remove("landing");
      void stamp.offsetWidth;
      stamp.classList.add("landing");
    }
  };
  flip.hidden = false;
  flip.addEventListener("click", () => {
    const passed = slip.dataset.state === "held";
    slip.dataset.state = passed ? "passed" : "held";
    flip.setAttribute("aria-pressed", String(passed));
    flip.textContent = passed ? "Show the shortcut" : "Show the fix";
    land();
  });
  land();
}

// Links into the old single-page docs (#connect, #api …) still land somewhere useful.
const moved = {
  connect: "/docs/guides/connect/", claude: "/docs/guides/connect/#claude-ai", editors: "/docs/guides/connect/#claude-code",
  cursor: "/docs/guides/cursor/", cline: "/docs/guides/connect/#cline", api: "/docs/reference/hosted-api/",
  agents: "/docs/reference/hosted-api/#for-agents", auth: "/docs/reference/hosted-api/#publisher-gateways",
  local: "/docs/reference/mcp-tools/", source: "/docs/guides/staged-review/#through-mcp",
  "connection-test": "/docs/reference/hosted-api/#test-the-hosted-connection",
};
if (location.pathname === "/docs/" && moved[location.hash.slice(1)]) location.replace(moved[location.hash.slice(1)]);
