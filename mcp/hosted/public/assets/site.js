// Copy buttons, tabs, the hero's held/passed toggle, the mobile menus, and redirects from the old single-page docs.
const copyText = async (text, button) => {
  try {
    await navigator.clipboard.writeText(text);
    button.lastChild.textContent = "Copied";
    button.dataset.done = "";
  } catch {
    button.lastChild.textContent = "Select and copy";
  }
  setTimeout(() => { button.lastChild.textContent = "Copy"; delete button.dataset.done; }, 2200);
};

const copyIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-3.5" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';

if (navigator.clipboard) {
  for (const slot of document.querySelectorAll("[data-copy-slot]")) {
    const scope = slot.closest(".code-block, [data-tabs]") || slot.parentElement;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-btn";
    button.innerHTML = copyIcon + "<span>Copy</span>";
    button.setAttribute("aria-label", "Copy to clipboard");
    button.addEventListener("click", () => {
      const panel = [...scope.querySelectorAll("[data-copy]")].find(el => !el.hidden) || scope;
      const pre = panel.querySelector("pre");
      if (pre) copyText(pre.textContent, button);
    });
    slot.append(button);
  }
}

// Tabs (WAI-ARIA tabs pattern)
for (const group of document.querySelectorAll("[data-tabs]")) {
  const tabs = [...group.querySelectorAll('[role="tab"]')];
  const show = tab => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (e.key === "Home" || e.key === "End" || step) {
        e.preventDefault();
        const next = e.key === "Home" ? tabs[0] : e.key === "End" ? tabs.at(-1) : tabs[(i + step + tabs.length) % tabs.length];
        next.focus();
        show(next);
      }
    });
  });
}

// Hero: flip between the held shortcut and the fix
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
}

// Close a mobile menu when one of its links is chosen
for (const menu of document.querySelectorAll("details[data-menu]")) {
  menu.addEventListener("click", e => { if (e.target.closest("a")) menu.open = false; });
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
