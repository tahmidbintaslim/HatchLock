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
    credentials: "omit",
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
    data.count !== data.lines.length ||
    !data.lines.every(
      (n) => Number.isInteger(n) && n > 0 && n <= proposed.split("\n").length,
    ) ||
    data.status !== (data.count ? "found" : "clear")
  )
    throw Error();
  return data;
}

function setupLab(lab) {
  const get = (id) => document.getElementById(id);
  const run = get("run");
  const state = get("state");
  const buttons = samples.map(([label], i) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => select(i);
    lab.querySelector(".choices").append(button);
    return button;
  });
  const results = [get("left"), get("right")];
  let current;
  function render(id, code, fixed) {
    get(id).replaceChildren(
      ...code.split("\n").map((line, i) => {
        const row = document.createElement("span");
        row.className = "row" + (i === 0 ? (fixed ? " fix" : " hit") : "");
        row.dataset.n = i + 1;
        row.textContent = line;
        return row;
      }),
    );
  }
  function reset() {
    for (const el of results) {
      el.className = "pending";
      el.textContent = "Ready to check";
    }
  }
  function select(i) {
    current = samples[i];
    buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    get("file").textContent = current[1];
    render("before", current[2], false);
    render("after", current[3], true);
    const heading = document.querySelector(".example h2");
    if (heading) {
      heading.textContent = [
        "How does 3 + 1 become 31?",
        "Why does the cart crash?",
        "What if closing the file fails?",
      ][i];
      heading.nextElementSibling.textContent = [
        "An agent silences TypeScript with a comment. The count is still text, so adding one to the cart gives the wrong total.",
        "The agent tells the type checker to ignore a string where Python needs an integer.",
        "The agent hides a warning. A failed write could go unnoticed if the program ignores the error from Close.",
      ][i];
    }
    get("why").textContent = current[4];
    reset();
    state.textContent =
      "Only the displayed samples and filename go to HatchLock.";
    run.textContent = "Run both edits →";
  }
  run.onclick = async () => {
    if (run.disabled) return;
    const [, filename, a, b] = current;
    [run, ...buttons].forEach((button) => (button.disabled = true));
    reset();
    state.textContent = "Checking both edits…";
    try {
      const pair = await Promise.all([
        check(filename, a, 1),
        check(filename, b, 2),
      ]);
      pair.forEach(({ status, lines }, i) => {
        results[i].className = status;
        results[i].textContent = lines.length
          ? "Suppression on line " + lines.join(", ")
          : "No suppressions found";
      });
      state.textContent = "Live results from HatchLock · " + filename;
    } catch {
      results.forEach((el) => (el.textContent = "Unverified"));
      state.textContent = "Couldn’t verify both results. Please try again.";
    } finally {
      [run, ...buttons].forEach((button) => (button.disabled = false));
      run.textContent = "Run again →";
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
    if (!head || !code || !navigator.clipboard) continue;
    const button = document.createElement("button");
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
    head.append(button);
  }
}
