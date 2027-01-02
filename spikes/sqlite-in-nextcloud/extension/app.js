// The smallest page that shows rows and lost edits. `store(call, ...args)` is also what the browser test calls.
async function send(message) {
  const answer = await chrome.runtime.sendMessage(message);
  if (answer.error) throw new Error(answer.error);
  return answer.result;
}

const ready = send({ to: "background" });

async function store(call, ...args) {
  await ready;
  return send({ to: "store", call, args });
}

const list = (id, lines) =>
  document.getElementById(id).replaceChildren(
    ...lines.map((line) => Object.assign(document.createElement("li"), { textContent: line })),
  );

async function show() {
  const [items, conflicts, info] = [await store("items"), await store("conflicts"), await store("info")];
  // Everything is stored; the page shows the first rows only.
  list("items", items.slice(0, 200).map((item) => `${item.title} (${item.qty})`));
  list("conflicts", conflicts.map((lost) => `${lost.field}: ${lost.value}`));
  document.getElementById("state").textContent = `${items.length} rows, ${info.pending} changes waiting`;
}

document.getElementById("add").addEventListener("submit", async (event) => {
  event.preventDefault();
  await store("add", [{ title: new FormData(event.target).get("title"), qty: 1 }]);
  event.target.reset();
  await show();
});

globalThis.store = store;
globalThis.show = show;
await show();
