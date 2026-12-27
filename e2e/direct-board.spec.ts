import { expect, test } from '@playwright/test'

// Point at a single-image tile on a disposable board with several rows.
// Run against next start to exercise streamed HTML without the dev overlay.
const path = process.env.BOARD_PHOTO_TEST_PATH
test.skip(!path, 'Set BOARD_PHOTO_TEST_PATH=/boards/<id>?tile=<id>')
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('only the selected photo loads until Close, then the original card keeps focus', async ({ page }) => {
  await page.goto(path!)
  const close = page.getByTestId('lightbox-close-btn')
  await expect(close).toBeFocused()
  await expect(page.locator('[data-active-photo]')).toBeVisible()
  await expect(page.locator('.gallery-grid img, [data-slide] img')).toHaveCount(0)

  const board = new URL(page.url())
  const card = page.getByTestId('tile-card-' + board.searchParams.get('tile'))
  board.searchParams.delete('tile')
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(board.href)
  await expect(card).toBeFocused()
  await expect(card).toBeInViewport()
  await expect(card.locator('img')).toBeVisible()

  await page.keyboard.press('Enter')
  await expect(close).toBeFocused()
  await page.goBack()
  await expect(card).toBeFocused()
  await page.goForward()
  await expect(close).toBeFocused()
})

test('the streamed viewer has a working exit without the page bundle', async ({ page }) => {
  await page.route('**/_next/static/**/*.js*', route => route.abort())
  await page.goto(path!)
  const close = page.getByRole('link', { name: 'Close', exact: true })
  await expect(close).toBeFocused()
  await expect(page.locator('dialog.viewer:modal')).toBeVisible()
  await close.tap()
  await expect(page.locator('.gallery-grid img').first()).toBeVisible()
  expect(new URL(page.url()).searchParams.has('tile')).toBe(false)
})
