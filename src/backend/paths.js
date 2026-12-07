import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

function ensure(dir) {
  mkdirSync(dir, { recursive: true })
  return dir
}

// ACDE_APP_DATA is set by the Dopame runtime to the app's private, writable
// data folder. The cwd fallback keeps `acdev dev` and tests working.
export function dataDir() {
  return ensure(process.env.ACDE_APP_DATA || join(process.cwd(), '.data'))
}

export function tmpDir() {
  return ensure(join(dataDir(), 'tmp'))
}

// Original bytes of a photo are kept here before the page writes a modified
// copy back, so an accidental bad edit can be undone from the app data folder.
export function backupDir() {
  return ensure(join(dataDir(), 'backups'))
}
