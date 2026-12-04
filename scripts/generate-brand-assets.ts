import { readFile } from "node:fs/promises"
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
const illustration = await readFile(
  "src/assets/brand/hero-slicedearth.webp",
  "base64",
)

await sharp(mark).resize(32, 32).png().toFile("public/favicon-32.png")
await sharp(mark).resize(180, 180).png().toFile("public/apple-touch-icon.png")

// Render with the same self-hosted font as the site, rather than SVG font fallbacks.
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  })
  await page.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: 'Instrument Sans'; font-weight: 400 700; src: url(data:font/woff2;base64,${font}) format('woff2'); }
    @font-face { font-family: Caveat; font-weight: 700; src: url(data:font/woff2;base64,${signature}) format('woff2'); }
    * { box-sizing: border-box; }
    body { margin: 0; width: 1200px; height: 630px; color: white; font-family: 'Instrument Sans', sans-serif; background: #13181b; }
    body::after { position: absolute; inset: auto 0 0; height: 28px; background: #f4f5f2; clip-path: polygon(0 100%, 100% 0, 100% 100%); content: ''; }
    main { position: absolute; inset: 52px 64px; }
    header { display: flex; gap: 12px; align-items: center; font-size: 24px; font-weight: 700; }
    header img { width: 42px; height: 42px; }
    .earth { position: absolute; top: 0; right: -24px; width: 534px; }
    .signature { margin: 91px 0 0; color: #a6c9f6; font: 700 42px Caveat, cursive; }
    h1 { margin: 8px 0 22px; font-size: 52px; font-weight: 600; line-height: 1.1; }
    p { margin: 0; color: #c4cdd1; font-size: 24px; }
    </style></head><body><main>
    <header><img src="data:image/svg+xml;base64,${mark.toString("base64")}" alt=""><span>slicedearth</span></header>
    <img class="earth" src="data:image/webp;base64,${illustration}" alt="">
    <p class="signature">Hey, I'm Aser.</p>
    <h1>Web delivery &amp;<br>security tools</h1>
    <p>Cybersecurity, public data and practical web tools.</p>
    </main></body></html>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: "public/og-image.png" })
} finally {
  await browser.close()
}
console.log("Generated favicon, touch icon and Open Graph image.")
