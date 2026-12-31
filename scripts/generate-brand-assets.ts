import { readFile, writeFile } from "node:fs/promises"
import { chromium } from "@playwright/test"
import sharp from "sharp"

const mark = await readFile("src/assets/brand/slicedearth-mark.svg")
const font = await readFile(
  "public/fonts/instrument-sans-latin-variable.woff2",
  "base64",
)
const signature = await readFile(
  "public/fonts/caveat-latin-700.woff2",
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
    @font-face { font-family: Caveat; font-weight: 700; src: url(data:font/woff2;base64,${signature}) format('woff2'); }
    @font-face { font-family: Newsreader; font-weight: 500; src: url(data:font/woff2;base64,${editorial}) format('woff2'); }
    body { margin: 0; height: 100vh; display: grid; place-content: center; justify-items: center; background: #101415; color: #f6f5ef; font-family: 'Instrument Sans', sans-serif; }
    header { display: flex; align-items: center; gap: 10px; font-size: 32px; font-weight: 700; }
    h1 { margin: 52px 0 32px; font: 500 160px/1.05 Newsreader, serif; }
    h1 span { color: #5eead4; font: 700 1.12em/1.05 Caveat, cursive; }
    p { margin: 0; font-size: 36px; color: #b6bebd; }
    </style></head><body>
    <header><img src="data:image/svg+xml;base64,${mark.toString("base64")}" width="60" height="60" alt="">slicedearth</header>
    <h1>Hey, I&rsquo;m <span>Aser.</span></h1>
    <p>Web delivery &amp; security tools</p>
    </body></html>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: "public/og-image.png" })
} finally {
  await browser.close()
}
console.log("Generated favicon, touch icon and Open Graph image.")
