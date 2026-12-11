// Store listing images for the Edge Add-ons and Chrome Web Store, made from the README
// screenshots in docs/images (run scripts/readme-screenshots.mjs first if they're missing).
//
//   node scripts/store-images.mjs
//
// Writes docs/images/store/: four 1280×800 screenshots and the 440×280 promo tile.
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const IMAGES = path.resolve(here, "../../docs/images");
const OUT = path.join(IMAGES, "store");
mkdirSync(OUT, { recursive: true });

const img = (name) => `data:image/png;base64,${readFileSync(path.join(IMAGES, name)).toString("base64")}`;
const icon = `data:image/png;base64,${readFileSync(path.resolve(here, "../../extension/icons/icon-128.png")).toString("base64")}`;
const font = "font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;";

const pages = {
  // A full app screen, scaled to exactly 1280×800.
  "1-library.png": { w: 1280, h: 800, html: `<img src="${img("library.png")}" style="width:1280px;height:800px;display:block">` },
  "3-item.png": { w: 1280, h: 800, html: `<img src="${img("item-github.png")}" style="width:1280px;height:800px;display:block">` },
  "4-search.png": { w: 1280, h: 800, html: `<img src="${img("search.png")}" style="width:1280px;height:800px;display:block">` },
  // The popup's three states, captioned.
  "2-extension.png": {
    w: 1280,
    h: 800,
    html: `<div style="${font}width:1280px;height:800px;box-sizing:border-box;padding:44px 56px;background:linear-gradient(180deg,#f4f4f6,#e9e9ee);">
      <div style="display:flex;align-items:center;gap:14px;"><img src="${icon}" style="width:40px;height:40px">
        <div style="font-size:30px;font-weight:650;color:#18181b;letter-spacing:-0.02em">Save anything worth keeping, in one click</div></div>
      <div style="display:flex;gap:36px;justify-content:center;margin-top:34px;">
        ${[
          ["extension-linkedin.png", "LinkedIn: the link, your title and tags"],
          ["extension-github.png", "Other sites: their public preview"],
          ["extension-saved.png", "Saved, with one way back to it"],
        ]
          .map(
            ([file, caption]) => `<figure style="margin:0;width:340px;text-align:center">
              <img src="${img(file)}" style="width:340px;height:567px;object-fit:cover;object-position:top;border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.14);border:1px solid #d9d9de;display:block">
              <figcaption style="margin-top:16px;font-size:17px;color:#3f3f46">${caption}</figcaption></figure>`,
          )
          .join("")}
      </div></div>`,
  },
  "promo-small.png": {
    w: 440,
    h: 280,
    html: `<div style="${font}width:440px;height:280px;box-sizing:border-box;padding:36px;background:#18181b;color:#fafafa;display:flex;flex-direction:column;justify-content:center;gap:14px">
      <div style="display:flex;align-items:center;gap:12px"><img src="${icon}" style="width:44px;height:44px;border-radius:10px;box-shadow:0 0 0 1px #52525b">
        <div style="font-size:30px;font-weight:700;letter-spacing:-0.02em">Postshelf</div></div>
      <div style="font-size:21px;line-height:1.3;font-weight:600">Never lose an idea worth keeping.</div>
      <div style="font-size:14px;color:#a1a1aa;line-height:1.4">Save LinkedIn posts, articles, papers, repos and videos with your notes, tags and collections.</div></div>`,
  },
};

const browser = await chromium.launch({ channel: process.env.SHOTS_CHANNEL ?? "msedge" });
try {
  for (const [file, { w, h, html }] of Object.entries(pages)) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0">${html}</body></html>`);
    await page.waitForLoadState("load");
    await page.screenshot({ path: path.join(OUT, file) });
    await page.close();
    console.log(`docs/images/store/${file} (${w}×${h})`);
  }
} finally {
  await browser.close();
}
