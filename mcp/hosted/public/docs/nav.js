const el = (selector) => document.querySelector(selector);
const pages = [...document.querySelectorAll(".article section")];
const picker = el(".mobile select");
const dialog = el("dialog");
const query = el("dialog input");
const results = el("#hits");
const links = [...document.querySelectorAll("#side a")];
const title = (page) => page.querySelector("h1").textContent;
const outline = el("#outline");
pages.forEach((page) => {
  picker.add(new Option(title(page), page.id));
  page
    .querySelectorAll("h2")
    .forEach((heading, i) => (heading.id = page.id + "-" + (i + 1)));
});
function showPage(focus) {
  const target = document.getElementById(location.hash.slice(1));
  const active =
    target === el("main")
      ? pages.find((page) => !page.hidden) || pages[0]
      : target?.closest(".article section") || pages[0];
  for (const page of pages) page.hidden = page !== active;
  for (const link of links) {
    if (link.hash === "#" + active.id)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  picker.value = active.id;
  document.title = title(active) + " · HatchLock Docs";
  const headings = [...active.querySelectorAll("h2")];
  outline.replaceChildren();
  if (headings.length) {
    const label = document.createElement("strong");
    label.textContent = "On this page";
    outline.append(label);
    for (const heading of headings) {
      const link = document.createElement("a");
      link.textContent = heading.textContent;
      link.href = "#" + heading.id;
      outline.append(link);
    }
  }
  const help = document.createElement("a");
  help.href = "/contact/";
  help.textContent = "Get help →";
  help.className = "help";
  outline.append(help);
  if (focus) active.focus({ preventScroll: true });
  if (target?.matches("h2")) target.scrollIntoView();
  else window.scrollTo(0, 0);
}
picker.onchange = () => (location.hash = picker.value);
el(".mobile").hidden = false;
window.addEventListener("hashchange", () => showPage(true));
showPage(false);

const index = pages.map((page) => ({
  page,
  heading: title(page).toLowerCase(),
  content: [...page.querySelectorAll("h1,h2,h3,p,li,pre")]
    .map((node) => node.textContent.toLowerCase())
    .join(" "),
}));
function search() {
  const words = query.value.toLowerCase().trim().split(/\s+/);
  results.replaceChildren();
  const matches = index.filter((entry) =>
    words.every((word) => entry.content.includes(word)),
  );
  const score = (entry) =>
    words.filter((word) => entry.heading.includes(word)).length;
  matches.sort((a, b) => score(b) - score(a));
  for (const { page } of matches) {
    const hit = document.createElement("a");
    hit.href = "#" + page.id;
    hit.textContent = title(page);
    hit.onclick = () => {
      dialog.close();
      if (location.hash === hit.hash) showPage(true);
    };
    results.append(hit);
  }
  if (!results.children.length)
    results.textContent = "No results. Try Cursor, MCP or staged files.";
}
const openButton = el("#open");
openButton.hidden = false;
openButton.onclick = () => {
  query.value = "";
  search();
  dialog.showModal();
  query.focus();
};
query.oninput = search;
el("#close").onclick = () => dialog.close();
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!dialog.open) openButton.click();
  }
  if (!dialog.open) return;
  if (event.key === "Escape") {
    event.preventDefault();
    dialog.close();
    return;
  }
  if (event.key === "Enter" && event.target === query)
    results.firstElementChild?.click();
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const items = [query, ...results.children];
    const offset = event.key === "ArrowDown" ? 1 : -1;
    items[
      (items.indexOf(document.activeElement) + offset + items.length) %
        items.length
    ].focus();
  }
});
