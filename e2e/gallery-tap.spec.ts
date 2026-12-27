import { expect, test } from '@playwright/test'

// Use a populated local board or share path. Hold the client bundles so
// even a fast machine exercises the gap between SSR and hydration.
const board = process.env.TEST_GALLERY_PATH
test.skip(!board, 'Set TEST_GALLERY_PATH to a local gallery with two photos')
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

test('releases pressed feedback if the client scripts never load', async ({ page }) => {
  await page.route('**/_next/static/**/*.js*', route => route.abort())
  await page.goto(board!, { waitUntil: 'commit' })
  const card = page.locator('[data-tile-id]').nth(1)
  await expect(card.locator('img')).toBeVisible()
  await card.tap()
  await expect(card).toHaveCSS('opacity', '0.65')
  await expect(card).toHaveCSS('opacity', '1')
  await expect(page.locator('.layout-tabs [aria-pressed]')).toHaveCount(0)
  await expect(page.locator('dialog.viewer[open]')).toHaveCount(0)
})

for (const layout of ['grid', 'masonry']) {
  test(`opens a pre-hydration ${layout} tap once`, async ({ page, baseURL }) => {
    await page.addInitScript(mode => localStorage.setItem('boardwalker:layout', mode), layout)
    let release!: () => void
    const ready = new Promise<void>(resolve => { release = resolve })
    await page.route('**/_next/static/**/*.js*', async route => {
      await ready
      await route.continue()
    })
    const url = new URL(board!, baseURL)
    if (layout === 'masonry') {
      // A shared link can outlive its selected photo.
      url.searchParams.set('tile', '00000000-0000-4000-8000-000000000000')
      url.searchParams.set('photo', '2')
    }
    await page.goto(url.href, { waitUntil: 'commit' })
    const card = page.locator('[data-tile-id]').nth(1)
    await expect(card.locator('img')).toBeVisible()
    await expect(page.locator('.layout-tabs [aria-pressed]')).toHaveCount(0)
    const start = new URL(page.url())
    const selected = new URL(start)
    selected.searchParams.set('tile', (await card.getAttribute('data-tile-id'))!)
    selected.searchParams.delete('photo')
    await card.tap()
    await expect(card).toHaveCSS('opacity', '0.65')
    await card.tap()
    // A slow but successful download still opens the original selection.
    if (layout === 'grid') await expect(card).toHaveCSS('opacity', '1')
    release()
    await expect(page.locator('dialog.viewer[open]')).toHaveCount(1)
    await expect(page).toHaveURL(selected.href)
    await page.goBack()
    await expect(page).toHaveURL(start.href)
    await expect(page.locator('dialog.viewer[open]')).toHaveCount(0)
    await expect(card).toHaveCSS('opacity', '1')
  })
}
