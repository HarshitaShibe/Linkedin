import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * The extension's LinkedIn content script (extension/src/linkedin-post.js), run as-is in
 * jsdom against a mock feed: right-click an element, ask "which post?", check the answer.
 */
type Handler = (message: unknown, sender: { id: string }, sendResponse: (r: { url: string | null }) => void) => void;
let handler: Handler;

beforeAll(() => {
  const code = readFileSync(path.resolve(process.cwd(), "../extension/src/linkedin-post.js"), "utf8");
  const chrome = { runtime: { id: "ext", onMessage: { addListener: (h: Handler) => (handler = h) } } };
  new Function("chrome", code)(chrome);
  document.body.innerHTML = `
    <main class="feed">
      <div data-urn="urn:li:activity:7111111111111111111">
        <a id="a-author" href="https://www.linkedin.com/in/alice/">Alice</a>
        <p id="a-text">Post A <strong id="a-deep">text</strong></p>
        <div data-id="urn:li:comment:(urn:li:activity:7111111111111111111,999)"><p id="a-comment">nice</p></div>
      </div>
      <article class="card">
        <div class="header"><a href="https://www.linkedin.com/in/bob/">Bob</a> · <a href="/feed/update/urn%3Ali%3Aactivity%3A7222222222222222222/">2h</a></div>
        <p id="b-text">Post B</p><img id="b-img" src="https://media.licdn.com/b.jpg" />
      </article>
      <article class="card">
        <a href="/posts/carol_hello-activity-7333333333333333333-AbCd">1d</a>
        <p id="c-text">Carol's comment on a shared post</p>
        <div class="reshare" role="article">
          <a href="/feed/update/urn:li:ugcPost:7444444444444444444/">original</a>
          <p id="d-text">The shared post</p>
        </div>
      </article>
      <aside><p id="outside">Promoted</p></aside>
      <section><div class="sidebar"><p id="beside-b">Next to a post</p></div>
        <article><a href="/feed/update/urn:li:activity:7555555555555555555/">3h</a><p id="e-text">Post E</p></article></section>
    </main>
    <div id="other-page-area"><div><a href="/feed/update/urn:li:activity:7666666666666666666/">5h</a></div><p id="near-f">not in a post</p></div>`;
});

function rightClickAndAsk(selector: string, message: unknown = { type: "postshelf:post-at-click" }, sender = { id: "ext" }) {
  document.querySelector(selector)!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  let answer: { url: string | null } | undefined;
  handler(message, sender, (r) => (answer = r));
  return answer?.url;
}

describe("extension: LinkedIn post under the right-click", () => {
  it("finds the post from its ID attribute, from any element inside it", () => {
    const a = "https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/";
    expect(rightClickAndAsk("#a-text")).toBe(a);
    expect(rightClickAndAsk("#a-deep")).toBe(a);
    expect(rightClickAndAsk("#a-author")).toBe(a); // profile link inside the post → the post
    expect(rightClickAndAsk("#a-comment")).toBe(a); // a comment → its post
  });

  it("finds the post from its own permalink when there is no ID attribute", () => {
    expect(rightClickAndAsk("#b-text")).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7222222222222222222/");
    expect(rightClickAndAsk("#b-img")).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7222222222222222222/");
    expect(rightClickAndAsk("#d-text")).toBe("https://www.linkedin.com/feed/update/urn:li:ugcPost:7444444444444444444/");
  });

  it("never guesses between two posts, and returns nothing outside posts", () => {
    expect(rightClickAndAsk("#c-text")).toBeNull(); // card links to its own post and the shared one
    expect(rightClickAndAsk("#outside")).toBeNull();
    expect(rightClickAndAsk("#e-text")).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7555555555555555555/");
    // Next to a post, or near a permalink, but not inside a post card → nothing.
    expect(rightClickAndAsk("#beside-b")).toBeNull();
    expect(rightClickAndAsk("#near-f")).toBeNull();
  });

  it("only answers this extension's own question", () => {
    document.querySelector("#a-text")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    let called = false;
    handler({ type: "something-else" }, { id: "ext" }, () => (called = true));
    handler({ type: "postshelf:post-at-click" }, { id: "another-extension" }, () => (called = true));
    expect(called).toBe(false);
  });
});
