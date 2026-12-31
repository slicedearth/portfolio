import { readFile, writeFile } from "node:fs/promises"
import { chromium } from "@playwright/test"
import sharp from "sharp"
import { siteName, siteTagline } from "../src/site.ts"

const mark = await readFile("src/assets/brand/slicedearth-mark.svg")
const font = await readFile(
  "public/fonts/instrument-sans-latin-variable.woff2",
  "base64",
)
const editorial = await readFile(
  "public/fonts/newsreader-latin-500.woff2",
  "base64",
)

await writeFile("public/favicon.svg", mark)
await sharp(mark).resize(32, 32).png().toFile("public/favicon-32.png")
await sharp(mark).resize(180, 180).png().toFile("public/apple-touch-icon.png")

// Use the site's self-hosted fonts in the social preview.
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  })
  await page.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: 'Instrument Sans'; font-weight: 400 700; src: url(data:font/woff2;base64,${font}) format('woff2'); }
    @font-face { font-family: Newsreader; font-weight: 500; src: url(data:font/woff2;base64,${editorial}) format('woff2'); }
    body { margin: 0; height: 100vh; display: grid; place-content: center; justify-items: center; background: #101415; color: #f6f5ef; font-family: 'Instrument Sans', sans-serif; }
    h1 { display: flex; align-items: center; gap: 12px; margin: 0 26px 28px 0; font-size: 120px; line-height: 1; }
    p { margin: 0; font: 500 46px/1.1 Newsreader, serif; color: #b6bebd; }
    </style></head><body>
    <h1><img src="data:image/svg+xml;base64,${mark.toString("base64")}" width="164" height="164" alt="">${siteName}</h1>
    <p>${siteTagline}</p>
    </body></html>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: "public/og-image.png" })
} finally {
  await browser.close()
}
console.log("Generated favicon, touch icon and Open Graph image.")
