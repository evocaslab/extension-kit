// The service worker cannot start a worker and has no synchronous file access, so it only keeps the hidden page alive
// that holds the one database worker.
let opening;

async function open() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (contexts.length === 0) {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "Runs the database worker that all pages of the extension share",
    });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, answer) => {
  if (message.to !== "background") return false;
  opening ??= open().finally(() => (opening = undefined));
  opening.then(
    () => answer({}),
    (error) => answer({ error: String(error) }),
  );
  return true;
});
