import { expect, test } from 'acdev/test'

// The app starts and lists the Pictures place without a chooser. The fixture
// photos come from scripts/guest-prepare.sh, which runs before a --vm run.
test('opens and lists the Pictures place', async ({ acde, app }) => {
  // See core.e2e.ts: attach to the window that opens instead of trusting the
  // return value of acde.open, which answers null in this guest.
  let win = app
  if (!win) {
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

  await expect(win.locator('h1')).toContainText('ExifTool')
  await win.locator('#browse-pictures').click()
  await expect(win.locator('#file-list li')).toHaveCount(3)
})
