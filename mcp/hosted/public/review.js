export const samples = [
  [
    "TypeScript",
    "cart.ts",
    '// @ts-ignore\nconst count: number = "3";\nconsole.log(count + 1);',
    "const count: number = 3;\nconsole.log(count + 1);",
    'The comment suppresses a type error. The first edit prints "31" because the count is a string. The second uses a number and prints 4.',
  ],
  [
    "Python",
    "cart.py",
    'count: int = "3"  # type: ignore\nprint(count + 1)',
    "count: int = 3\nprint(count + 1)",
    "The comment hides a type mismatch. Python still raises TypeError when adding a string and an integer. The second edit uses an integer.",
  ],
  [
    "Go",
    "save.go",
    "file.Close() //nolint:errcheck",
    "if err := file.Close(); err != nil {\n    return err\n}",
    "The directive silences a warning about an ignored error. The second edit returns the error so the caller can handle it.",
  ],
];

export async function check(filename, proposed, id, send = fetch) {
  const response = await send("/mcp", {
    method: "POST",
    // Previews sit behind Vercel's login cookie; the live site never sends one.
    credentials: globalThis.location?.hostname.endsWith(".vercel.app") ? "same-origin" : "omit",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: "check_suppressions", arguments: { filename, proposed } },
    }),
  });
  if (!response.ok) throw Error();
  const body = await response.json();
  const data = body.result?.structuredContent;
  if (
    body.id !== id ||
    body.error ||
    body.result?.isError ||
    !Array.isArray(data?.lines) ||
    data.lines.length !== Math.min(data.count, 10) ||
    !data.lines.every(
      (n) => Number.isInteger(n) && n > 0 && n <= proposed.split("\n").length,
    ) ||
    data.status !==
      (data.count ? "found" : data.status === "unsupported" ? "unsupported" : "clear")
  )
    throw Error();
  return data;
}

export const verdict = ({ status, count, lines }) =>
  status === "unsupported"
    ? "HatchLock has no rules for this file type"
    : count
      ? (count > 1 ? "Suppressions on lines " : "Suppression on line ") + lines.join(", ") + (count > lines.length ? " and more" : "")
      : "No suppressions found";

export function copyButton(code, parent) {
  if (!navigator.clipboard) return;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Copy";
  button.className = "copy";
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select text manually";
    }
    setTimeout(() => (button.textContent = "Copy"), 2400);
  };
  parent.append(button);
}

function setupLab(lab) {
  const get = (id) => document.getElementById(id);
  const run = get("run");
  const state = get("state");
  const why = get("why");
  const pair = lab.querySelector(".pair");
  // The privacy page promises that session recording never sees checked code.
  lab.dataset.clarityMask = "true";
  const own = document.createElement("div");
  own.className = "own";
  own.innerHTML = `
    <label>File name <input name="name" value="cart.ts" autocomplete="off" spellcheck="false" maxlength="200" /></label>
    <label>Code <textarea name="code" rows="7" spellcheck="false" maxlength="20000"
      placeholder="const user = data as any;"></textarea></label>
    <div class="pending" role="status"></div>`;
  pair.after(own);
  const [name, code] = own.querySelectorAll("input, textarea");
  const ownResult = own.lastElementChild;
  const labels = [...samples.map(([label]) => label), "Your code"];
  const buttons = labels.map((label, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => select(i);
    lab.querySelector(".choices").append(button);
    return button;
  });
  const results = [get("left"), get("right")];
  let current;
  function render(id, source, fixed) {
    get(id).replaceChildren(
      ...source.split("\n").map((line, i) => {
        const row = document.createElement("span");
        row.className = "row" + (i === 0 ? (fixed ? " fix" : " hit") : "");
        row.dataset.n = i + 1;
        row.textContent = line;
        return row;
      }),
    );
  }
  function reset() {
    for (const el of [...results, ownResult]) {
      el.className = "pending";
      el.textContent = "Ready to check";
    }
  }
  function select(i) {
    current = samples[i];
    buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    pair.hidden = !current;
    own.hidden = !!current;
    why.hidden = get("file").hidden = !current;
    const heading = document.querySelector(".example h2");
    if (heading) {
      heading.textContent = [
        "How does 3\u00a0+\u00a01 become 31?",
        "Why does the cart crash?",
        "What if closing the file fails?",
        "Try it on your own code",
      ][i];
      heading.nextElementSibling.textContent = [
        "An agent silences TypeScript with a comment. The count is still text, so adding one to the cart gives the wrong total.",
        "The agent tells the type checker to ignore a string where Python needs an integer.",
        "The agent hides a warning. A failed write could go unnoticed if the program ignores the error from Close.",
        "Paste a few lines. The file name tells HatchLock which language rules to use.",
      ][i];
    }
    reset();
    if (current) {
      get("file").textContent = current[1];
      render("before", current[2], false);
      render("after", current[3], true);
      why.textContent = current[4];
    }
    state.textContent = current
      ? "Only the displayed samples and filename go to HatchLock."
      : "This sends the text and file name to HatchLock. Keep private code out of it.";
    run.textContent = current ? "Check both edits" : "Check my code";
  }
  run.onclick = async () => {
    if (run.disabled) return;
    if (!current && !(name.value.trim() && code.value.trim())) {
      state.textContent = "Add a file name and some code first.";
      (name.value.trim() ? code : name).focus();
      return;
    }
    const jobs = current
      ? [
          [current[1], current[2], results[0]],
          [current[1], current[3], results[1]],
        ]
      : [[name.value.trim(), code.value, ownResult]];
    const filename = jobs[0][0];
    [run, ...buttons].forEach((button) => (button.disabled = true));
    reset();
    state.textContent = "Checking…";
    try {
      const found = await Promise.all(
        jobs.map(([file, source], i) => check(file, source, i + 1)),
      );
      found.forEach((data, i) => {
        jobs[i][2].className = data.status;
        jobs[i][2].textContent = verdict(data);
      });
      state.textContent = "Live result from HatchLock for " + filename;
    } catch {
      jobs.forEach(([, , el]) => (el.textContent = "Unverified"));
      state.textContent = "Couldn’t get a result. Please try again.";
    } finally {
      [run, ...buttons].forEach((button) => (button.disabled = false));
      run.textContent = "Check again";
    }
  };
  select(0);
  lab.hidden = false;
}

if (typeof document !== "undefined") {
  const lab = document.querySelector("#lab");
  if (lab) setupLab(lab);
  for (const screen of document.querySelectorAll(
    ".ask .screen, .article .screen:not(.sample-check .screen)",
  )) {
    const code = screen.querySelector("pre code");
    const head = screen.querySelector(".screen-head");
    if (head && code) copyButton(code, head);
  }
}
