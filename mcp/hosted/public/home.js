import { copyButton } from "/review.js";

const $ = (selector, root = document) => root.querySelector(selector);

// A row of buttons where exactly one is pressed.
function choose(group, labels, onpick) {
  const buttons = labels.map((label, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => pick(i, true);
    return button;
  });
  function pick(i, byUser) {
    buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    onpick(i, byUser);
  }
  group.append(...buttons);
  group.hidden = false;
  pick(0, false);
}

const sheets = [
  ["TypeScript", "// @ts-ignore", "Line 1 hides a type error."],
  ["Python", "# type: ignore", "Line 1 hides a type mismatch."],
  ["Go", "//nolint:errcheck", "Line 1 hides an unchecked error."],
  ["Java", "@SuppressWarnings", "Line 1 hides a compiler warning."],
  ["Rust", "#[allow(unused)]", "Line 1 hides unused code."],
];
const machine = $(".machine");
const text = $("#sheet-text");
const verdict = $("#verdict");
let feeding = 0;

choose($(".feed"), sheets.map(([label]) => label), async (i, byUser) => {
  const [, code, result] = sheets[i];
  const turn = ++feeding;
  const show = () => {
    text.textContent = code;
    // The mark on the sheet has a fixed width.
    text.setAttribute("font-size", Math.min(18, 260 / code.length).toFixed(1));
    verdict.textContent = result;
  };
  if (!byUser || matchMedia("(prefers-reduced-motion: reduce)").matches) return show();
  await $(".sheet", machine)
    .animate([{}, { transform: "translate(90px, 44px)", opacity: 0 }], { duration: 200, easing: "ease-in" })
    .finished.catch(() => {});
  if (turn !== feeding) return;
  show();
  for (const animation of machine.getAnimations({ subtree: true })) {
    animation.cancel();
    animation.play();
  }
});

// App links open another program. A page can't tell if that worked, so show the manual way too.
const after = $(".after");
for (const link of document.querySelectorAll(".apps [data-copy]")) {
  link.addEventListener("click", () => {
    const code = document.createElement("code");
    code.textContent = link.dataset.copy;
    const row = document.createElement("div");
    row.append(code);
    copyButton(code, row);
    after.replaceChildren(link.dataset.then, row);
  });
}
