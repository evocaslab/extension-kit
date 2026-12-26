// Passes calls from the extension's pages to the database worker and the answers back.
const worker = new Worker("db-worker.js", { type: "module" });
const waiting = new Map();
let last = 0;

worker.addEventListener("message", ({ data: { id, ...answer } }) => {
  waiting.get(id)?.(answer);
  waiting.delete(id);
});

chrome.runtime.onMessage.addListener((message, _sender, answer) => {
  if (message.to !== "store") return false;
  waiting.set(++last, answer);
  worker.postMessage({ id: last, call: message.call, args: message.args });
  return true;
});
