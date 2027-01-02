// A stand-in for the few Nextcloud answers the spike uses, kept in memory on 127.0.0.1. It checks the request token, and
// If-Match and If-None-Match the way sabre/dav does. It is not Nextcloud: no locks, no quota, no real sign-in.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const TOKEN = "fake-request-token";
const FILES = "/remote.php/dav/files/";

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export class FakeWebdav {
  files = new Map();
  /** Who is signed in. All accounts see the same files here. */
  user = "tester";
  folders = new Set([""]);
  /** Every request as `METHOD path`, for counting. */
  log = [];
  /** Statuses of refused writes. */
  refused = [];
  /** Milliseconds before each answer. */
  delay = 0;
  /**
   * What happens to the next PUT whose name matches: `{ match, kind, onCut }`.
   * `nothing`: the connection drops and nothing is stored (Nextcloud with a part file);
   * `half`: it drops and the first half is stored under the final name (a storage written directly);
   * `lost-answer`: all is stored, the answer never arrives;
   * `stall`: the first half is stored, no answer comes, and `onCut` is told (to kill the browser there).
   */
  fault = undefined;

  async start(port = 0) {
    this.server = createServer((request, response) => {
      this.#answer(request, response).catch((error) => {
        response.writeHead(500).end(String(error));
      });
    });
    await new Promise((resolve) => this.server.listen(port, "127.0.0.1", resolve));
    this.port = this.server.address().port;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  address(folder) {
    return `http://127.0.0.1:${this.port}/apps/files/files?dir=/${folder}`;
  }

  put(path, bytes) {
    this.files.set(path, { bytes, etag: `"${randomUUID()}"`, modified: new Date().toUTCString() });
  }

  async #answer(request, response) {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    this.log.push(`${request.method} ${path}`);
    const body = await bodyOf(request);
    if (this.delay > 0) await new Promise((resolve) => setTimeout(resolve, this.delay));
    if (path === "/index.php/apps/files/") {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(`<html><head data-requesttoken="${TOKEN}" data-user="${this.user}"></head></html>`);
      return;
    }
    const dav = `${FILES}${this.user}/`;
    if (!path.startsWith(dav) || request.headers.requesttoken !== TOKEN) {
      response.writeHead(401).end();
      return;
    }
    const name = path.slice(dav.length).replace(/\/$/, "");
    const file = this.files.get(name);
    switch (request.method) {
      case "MKCOL":
        response.writeHead(this.folders.has(name) ? 405 : 201).end();
        this.folders.add(name);
        return;
      case "PROPFIND":
        response.writeHead(this.folders.has(name) ? 207 : 404, { "Content-Type": "application/xml" });
        response.end(this.#listing(name));
        return;
      case "GET":
        response.writeHead(file ? 200 : 404, file ? { ETag: file.etag } : {}).end(file?.bytes);
        return;
      case "DELETE":
        response.writeHead(this.files.delete(name) ? 204 : 404).end();
        return;
      case "PUT":
        this.#store(request, response, name, file, body);
        return;
      default:
        response.writeHead(405).end();
    }
  }

  #store(request, response, name, file, body) {
    const { "if-match": match, "if-none-match": none } = request.headers;
    const failed =
      (match !== undefined && (!file || (match !== "*" && match !== file.etag))) ||
      (none !== undefined && file && (none === "*" || none === file.etag));
    if (failed) {
      this.refused.push(`412 ${name}`);
      response.writeHead(412).end();
      return;
    }
    if (this.fault?.match.test(name)) {
      const { kind, onCut } = this.fault;
      this.fault = undefined;
      if (kind === "half" || kind === "stall") this.put(name, body.subarray(0, body.length / 2));
      if (kind === "lost-answer") this.put(name, body);
      if (kind !== "stall") request.socket.destroy();
      onCut?.();
      return;
    }
    this.put(name, body);
    response.writeHead(file ? 204 : 201, { ETag: this.files.get(name).etag }).end();
  }

  #listing(folder) {
    const inside = [...this.files].filter(([name]) => name.slice(0, name.lastIndexOf("/")) === folder);
    const one = (href, props) =>
      `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop></d:propstat></d:response>`;
    return (
      '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">' +
      one(`${FILES}${this.user}/${folder}/`, "<d:resourcetype><d:collection/></d:resourcetype>") +
      inside
        .map(([name, { bytes, modified }]) =>
          one(
            `${FILES}${this.user}/${name}`,
            `<d:resourcetype/><d:getcontentlength>${bytes.length}</d:getcontentlength>` +
              `<d:getlastmodified>${modified}</d:getlastmodified>`,
          ),
        )
        .join("") +
      "</d:multistatus>"
    );
  }
}
