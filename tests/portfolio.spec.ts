import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "./fixtures"
import { readFileSync } from "node:fs"

const projects = JSON.parse(
  readFileSync(
    new URL("../src/content/projects/projects.json", import.meta.url),
    "utf8",
  ),
) as Array<{ title: string }>

test("homepage presents the portfolio without accessibility violations", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "WHOISleuth" })).toBeVisible()
  const projectHeadings = page.locator("[data-project-card] h3")
  await expect(projectHeadings).toHaveText(
    projects.map(project => project.title),
  )
  await expect(page.locator("#main-content")).toBeVisible()

  const pageWidth = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }))
  expect(pageWidth.content).toBeLessThanOrEqual(pageWidth.viewport)

  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter(animation => animation.playState === "running")
        .map(animation => animation.finished),
    )
  })
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations).toEqual([])
})

test("the first project is visible on arrival and the skip link reaches the introduction", async ({
  page,
}) => {
  await page.goto("/")
  const firstImage = page.locator("[data-project-image]").first()
  await expect(firstImage).toBeInViewport()
  await expect(firstImage).toHaveAttribute("loading", "eager")
  await expect(firstImage).toHaveAttribute("fetchpriority", "high")
  await firstImage.evaluate(image => (image as HTMLImageElement).decode())

  await page.keyboard.press("Tab")
  const skipLink = page.getByRole("link", { name: "Skip to content" })
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toBeInViewport()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: /GitHub profile/ })).toBeFocused()

  const nav = page.getByRole("navigation", { name: "Primary" })
  const toggle = nav.locator("summary")
  if (await toggle.isVisible()) await toggle.click()
  await nav.getByRole("link", { name: "Projects" }).click()
  await expect(page).toHaveURL(/#projects$/)
  await expect(page.locator("#projects h2")).toBeInViewport()
})

test("large desktop layouts keep the page in proportion", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "Large viewport check runs once",
  )

  await page.emulateMedia({ reducedMotion: "reduce" })

  const frameWidths = []
  for (const viewport of [
    { width: 2560, height: 1440 },
    { width: 3840, height: 2160 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto("/")

    const layout = await page.evaluate(() => {
      const frame = document.querySelector<HTMLElement>(".site-frame")
      const hero = document.querySelector<HTMLElement>(".hero-shell")
      const projects = document.querySelector<HTMLElement>("#projects")
      const preview = document.querySelector<HTMLElement>(
        "[data-project-image]",
      )

      if (!frame || !hero || !projects || !preview) {
        throw new Error("Large-screen layout elements are missing")
      }

      return {
        viewportWidth: document.documentElement.clientWidth,
        contentWidth: document.documentElement.scrollWidth,
        frame: frame.getBoundingClientRect().toJSON(),
        hero: hero.getBoundingClientRect().toJSON(),
        projects: projects.getBoundingClientRect().toJSON(),
        preview: preview.getBoundingClientRect().toJSON(),
      }
    })

    expect(layout.contentWidth).toBeLessThanOrEqual(layout.viewportWidth)
    frameWidths.push(layout.frame.width)
    expect(layout.frame.left).toBeCloseTo(
      viewport.width - layout.frame.right,
      0,
    )
    expect(layout.hero.height).toBeLessThanOrEqual(viewport.height * 0.75)
    expect(layout.projects.top).toBeLessThan(viewport.height)
    expect(layout.preview.bottom).toBeLessThan(viewport.height)
  }
  expect(frameWidths[0]).toBeCloseTo(frameWidths[1], 0)
})

test("project screenshots remain fully visible across major viewports", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "Responsive image framing runs once",
  )

  await page.emulateMedia({ reducedMotion: "reduce" })

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 639, height: 900 },
    { width: 640, height: 900 },
    { width: 703, height: 1024 },
    { width: 704, height: 1024 },
    { width: 767, height: 1024 },
    { width: 768, height: 1024 },
    { width: 820, height: 1180 },
    { width: 1023, height: 900 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
    { width: 1536, height: 960 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
    { width: 3200, height: 1800 },
    { width: 3840, height: 2160 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto("/#projects")

    const alignment = await page.evaluate(() => {
      const navigation = document.querySelector('nav[aria-label="Primary"]')!
      const controls = Array.from(navigation.children).filter(
        element => element.getBoundingClientRect().width > 0,
      )
      return {
        frames: Array.from(document.querySelectorAll(".site-frame")).map(
          element => element.getBoundingClientRect().toJSON(),
        ),
        navigationLeft: controls[0].getBoundingClientRect().left,
        navigationRight: controls.at(-1)!.getBoundingClientRect().right,
      }
    })
    const contentFrame = alignment.frames[0]
    for (const frame of alignment.frames) {
      expect(frame.left).toBeCloseTo(contentFrame.left, 0)
      expect(frame.right).toBeCloseTo(contentFrame.right, 0)
    }
    expect(alignment.navigationLeft).toBeCloseTo(contentFrame.left, 0)
    expect(alignment.navigationRight).toBeCloseTo(contentFrame.right, 0)

    const projectImages = page.locator("[data-project-image]")
    await expect(projectImages).toHaveCount(projects.length)

    for (let index = 0; index < (await projectImages.count()); index += 1) {
      const projectImage = projectImages.nth(index)
      await projectImage.scrollIntoViewIfNeeded()
      await expect(projectImage).toBeVisible()
      await expect
        .poll(() =>
          projectImage.evaluate(image =>
            image instanceof HTMLImageElement ? image.naturalWidth : 0,
          ),
        )
        .toBeGreaterThan(0)
    }

    const imageStates = await projectImages.evaluateAll(images =>
      Promise.all(
        images.map(async image => {
          const element = image as HTMLImageElement
          // Measure the selected file without srcset's density-adjusted rounding.
          const asset = new Image()
          asset.src = element.currentSrc
          await asset.decode()
          const bounds = element.getBoundingClientRect()
          const frameBounds = element.closest("figure")!.getBoundingClientRect()
          const card = element.closest<HTMLElement>("[data-project-card]")!
          const mediaBounds = element.closest("a")!.getBoundingClientRect()
          const contentBounds = card
            .querySelector("h3")!
            .getBoundingClientRect()

          return {
            complete: element.complete,
            naturalHeight: asset.naturalHeight,
            naturalWidth: asset.naturalWidth,
            bounds: bounds.toJSON(),
            frameBounds: frameBounds.toJSON(),
            mediaBounds: mediaBounds.toJSON(),
            contentBounds: contentBounds.toJSON(),
          }
        }),
      ),
    )

    for (const image of imageStates) {
      expect(image.complete).toBe(true)
      expect(image.naturalWidth).toBeGreaterThanOrEqual(
        Math.floor(image.bounds.width),
      )
      expect(image.naturalHeight).toBeGreaterThan(0)
      // Responsive image candidates may round their intrinsic height by a pixel.
      const naturalHeight =
        (image.bounds.width * image.naturalHeight) / image.naturalWidth
      expect(Math.abs(image.bounds.height - naturalHeight)).toBeLessThanOrEqual(
        1,
      )
      for (const frame of [image.frameBounds, image.mediaBounds]) {
        expect(image.bounds.left).toBeGreaterThanOrEqual(frame.left - 1)
        expect(image.bounds.top).toBeGreaterThanOrEqual(frame.top - 1)
        expect(image.bounds.right).toBeLessThanOrEqual(frame.right + 1)
        expect(image.bounds.bottom).toBeLessThanOrEqual(frame.bottom + 1)
      }
      expect(image.bounds.bottom).toBeLessThanOrEqual(
        image.contentBounds.top + 1,
      )
    }

    const pageWidth = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }))
    expect(pageWidth.content).toBeLessThanOrEqual(pageWidth.viewport)
  }
})

test("enlarged text keeps content and navigation usable", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Text reflow runs once")
  await page.emulateMedia({ reducedMotion: "reduce" })

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto("/")
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = "200%"
      await document.fonts.ready
    })

    const layout = await page.evaluate(() => {
      const hero = document
        .querySelector(".hero-shell")!
        .getBoundingClientRect()
      return {
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
        clippedText: Array.from(
          document.querySelectorAll("h1, h2, h3, p, a, dt, dd"),
        )
          .filter(
            element =>
              element.clientWidth &&
              element.scrollWidth > element.clientWidth + 1,
          )
          .map(element => element.textContent?.trim()),
        heroClips: Array.from(
          document.querySelectorAll(
            ".hero-title, .hero-shell p, .hero-shell a",
          ),
        ).some(element => {
          const bounds = element.getBoundingClientRect()
          return (
            bounds.left < hero.left ||
            bounds.right > hero.right ||
            bounds.bottom > hero.bottom
          )
        }),
      }
    })
    expect(layout.content).toBeLessThanOrEqual(layout.viewport)
    expect(layout.clippedText).toEqual([])
    expect(layout.heroClips).toBe(false)

    const menu = page.locator("[data-mobile-nav]")
    if (await menu.isVisible()) {
      await menu.locator("summary").focus()
      await page.keyboard.press("Enter")
      await expect(menu).toHaveAttribute("open")
      await page.keyboard.press("Tab")
      const destination = menu.getByRole("link").first()
      await expect(destination).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(menu).not.toHaveAttribute("open")
    }
  }
})

test("portfolio content remains visible without JavaScript", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Static rendering runs once")
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  })
  try {
    await context.route("**/*", route =>
      new URL(route.request().url()).origin === new URL(baseURL!).origin
        ? route.continue()
        : route.abort(),
    )
    const page = await context.newPage()
    await page.goto(baseURL!)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(page.locator("[data-project-image]").first()).toBeInViewport()
    await expect(
      page.getByRole("heading", { name: "WHOISleuth" }),
    ).toBeVisible()
    await expect(page.locator("#about h2")).toBeVisible()
  } finally {
    await context.close()
  }
})

test("brand mark interaction reinforces the sliced layers", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Hover behaviour")

  await page.goto("/")

  const homeLink = page.getByRole("link", { name: "slicedearth home" })
  const topLayer = homeLink.locator('[data-brand-layer="top"]')
  await homeLink.hover()
  await expect
    .poll(() => topLayer.evaluate(layer => getComputedStyle(layer).transform))
    .not.toBe("none")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(topLayer).toHaveCSS("transform", "none")
})

test("mobile navigation supports keyboard dismissal and link navigation", async ({
  page,
}, testInfo) => {
  test.skip(
    !["mobile", "narrow-mobile"].includes(testInfo.project.name),
    "Mobile-only navigation check",
  )

  await page.goto("/")

  const menu = page.locator("[data-mobile-nav]")
  const toggle = menu.locator('summary[aria-label="Toggle navigation"]')
  const projectsLink = menu.getByRole("link", { name: "Projects" })

  await expect(menu).not.toHaveAttribute("open")
  await expect(projectsLink).not.toBeVisible()

  await toggle.focus()
  await page.keyboard.press("Enter")
  await expect(menu).toHaveAttribute("open", "")
  await expect(projectsLink).toBeVisible()
  await page.keyboard.press("Tab")
  await expect(projectsLink).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(menu).not.toHaveAttribute("open")
  await expect(toggle).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(menu).toHaveAttribute("open")
  await expect(projectsLink).toBeVisible()

  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter(animation => animation.playState === "running")
        .map(animation => animation.finished),
    )
  })
  const openMenuResults = await new AxeBuilder({ page }).analyze()
  expect(openMenuResults.violations).toEqual([])

  await projectsLink.click()
  await expect(menu).not.toHaveAttribute("open")
  await expect
    .poll(() =>
      page
        .locator("#projects h2")
        .evaluate(element => element.getBoundingClientRect().top),
    )
    .toBeGreaterThan(72)
})

test("404 pages are excluded from indexing", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Metadata check runs once")

  const response = await page.goto("/definitely-not-a-real-page")

  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  )
})

test("homepage metadata uses the primary domain", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Metadata check runs once")

  await page.goto("/")

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://www.slicedearth.dev/",
  )
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    "https://www.slicedearth.dev/",
  )
  await expect(page.locator("html")).toHaveAttribute("lang", "en-AU")
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
    "content",
    "en_AU",
  )
  await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute(
    "content",
    /slicedearth/,
  )

  const structuredData = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ??
      "{}",
  ) as {
    "@graph"?: Array<{
      "@type"?: string
      itemListElement?: unknown[]
      numberOfItems?: number
      url?: string
    }>
  }
  const profilePage = structuredData["@graph"]?.find(
    item => item["@type"] === "ProfilePage",
  )
  const projectList = structuredData["@graph"]?.find(
    item => item["@type"] === "ItemList",
  )

  expect(profilePage?.url).toBe("https://www.slicedearth.dev/")
  expect(projectList?.numberOfItems).toBe(projects.length)
  expect(projectList?.itemListElement).toHaveLength(projects.length)
  const person = structuredData["@graph"]?.find(
    item => item["@type"] === "Person",
  )
  expect(person).not.toHaveProperty("jobTitle")
})

test("project actions have contextual accessible names and safe new-tab links", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "Shared link semantics run once",
  )
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/#projects")
  for (const project of projects) {
    const card = page.locator("[data-project-card]").filter({
      has: page.getByRole("heading", { name: project.title, exact: true }),
    })
    await expect(
      card.getByRole("link", {
        name: `Source code for ${project.title}`,
        exact: true,
      }),
    ).toBeVisible()
    for (const link of await card.getByRole("link").all()) {
      await expect(link).toHaveAttribute("target", "_blank")
      await expect(link).toHaveAttribute("rel", /noopener/)
      await expect(link).toHaveAttribute("rel", /noreferrer/)
      expect(await link.getAttribute("aria-label")).toContain(project.title)
      await expect(link).toHaveAccessibleDescription(/\S/)
    }
  }
})
