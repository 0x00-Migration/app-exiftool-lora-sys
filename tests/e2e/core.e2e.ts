import { expect, test } from 'acdev/test'

// `acdev test --vm` runs this file on the host while the app runs in the guest
// desktop, so `home` is a guest path the test process cannot write. The three
// fixture photos are therefore prepared in the guest Pictures folder before the
// run (scripts/guest-prepare.sh), and this test verifies behavior through the
// UI: re-selecting a photo makes the app read the file from disk again, so the
// assertions after each step cover persistence as well as presentation.
test('reads, edits, diffs, undoes, removes GPS, and batch-processes', async ({ acde, app }) => {
  // The guest session persists between runs, so reuse an open window, otherwise
  // launch the app. acdev 1.2.3's open() answers null in this guest even though
  // the app does open, so attach to the window that appears instead.
  let win = app
  if (!win) {
    // Close the window an earlier run left open, so every run starts from the
    // same page state.
    try {
      await acde.window({ app: 'exiftool' }).close()
    } catch {
      // No window from an earlier run.
    }
    try {
      await acde.open('exiftool')
    } catch {
      // The window still opens; poll for it below.
    }
    for (let i = 0; i < 120 && !win; i++) {
      try {
        const open = acde.window({ app: 'exiftool' })
        if (await open.isOpen()) win = open
      } catch {
        // Not there yet.
      }
      if (!win) await new Promise((r) => setTimeout(r, 500))
    }
  }
  if (!win) throw new Error('ExifTool did not open in the guest')
  await win.waitFor({ state: 'open', timeout: 60000 })

  const options = win.locator('#file-list li')
  const select = async (name: string) => {
    await options.filter({ hasText: name }).click()
    await expect(win.locator('#file-list li[aria-selected=true]')).toContainText(name)
  }
  // Force a fresh read from disk: selecting another photo and coming back
  // re-fetches the bytes through acde:fs.
  const reselect = async (name: string) => {
    await select(name === 'alpha.jpg' ? 'beta.jpg' : 'alpha.jpg')
    await select(name)
  }

  await win.locator('#browse-pictures').click()
  await expect(options).toHaveCount(3)

  // Read: grouped metadata for the selected photo.
  await select('alpha.jpg')
  await expect(win.locator('#meta-groups')).toContainText('DateTimeOriginal')
  await expect(win.locator('#dt')).toHaveValue('2001-02-03 04:05:06')

  // Edit capture time, then confirm the new value survives a disk re-read.
  await win.locator('#dt').fill('2010-12-25 08:30:00')
  await win.locator('#offset').fill('+08:00')
  await win.locator('#save-time').click()
  await expect(win.locator('#changes')).toBeVisible()
  await expect(win.locator('#changes-list')).toContainText('ExifIFD:DateTimeOriginal')
  await reselect('alpha.jpg')
  await expect(win.locator('#dt')).toHaveValue('2010-12-25 08:30:00')

  // Undo restores the previous bytes.
  await win.locator('#undo').click()
  await expect(win.locator('#undo')).toBeDisabled()
  await reselect('alpha.jpg')
  await expect(win.locator('#dt')).toHaveValue('2001-02-03 04:05:06')

  // GPS removal, confirmed and verified by a disk re-read, then undone.
  // Search narrows the grouped list, and a photo with GPS links to a map.
  await select('gamma.jpg')
  await expect(win.locator('#remove-gps')).toBeEnabled()
  await win.locator('#search').fill('GPS')
  await expect(win.locator('#meta-groups')).toContainText('GPSLatitude')
  await expect(win.locator('#gps-map')).toBeVisible()
  const href = await win.locator('#gps-map').evaluate((el: Element) => el.getAttribute('href'))
  expect(href).toContain('openstreetmap.org/?mlat=37.8199&mlon=-122.4783')
  await win.locator('#search').fill('')
  await win.locator('#remove-gps').click()
  await win.locator('#confirm [data-role=ok]').click()
  await expect(win.locator('#changes-list')).toContainText('GPS:GPSLatitude')
  await reselect('gamma.jpg')
  await expect(win.locator('#remove-gps')).toBeDisabled()
  await win.locator('#undo').click()
  await reselect('gamma.jpg')
  await expect(win.locator('#remove-gps')).toBeEnabled()

  // Batch: set one capture time for every loaded photo.
  await win.locator('#batch-op').selectOption('set_capture_time')
  await win.locator('#batch-dt').fill('2020-02-29 09:15:00')
  await win.locator('#batch-offset').fill('+00:00')
  await win.locator('#batch-run').click()
  await expect(win.locator('#batch-results .r')).toHaveCount(3)
  await select('beta.jpg')
  await expect(win.locator('#dt')).toHaveValue('2020-02-29 09:15:00')

  const errors = await win.console({ level: 'error' })
  expect(errors.entries).toEqual([])
})
