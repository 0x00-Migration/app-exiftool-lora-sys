import { beforeAll, describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { binaries, run } from '../src/backend/engine/binaries.js'

// Layer 2 — real-engine integration. Runs only when the bundled runtime is
// present (after scripts/fetch-binaries.sh), so a plain unit run skips it.
const RUNTIME = process.env.EXIFTOOL_RUNTIME_DIR || join(process.cwd(), 'public', 'runtime')
const hasRuntime =
  existsSync(join(RUNTIME, 'perl', 'bin', 'perl')) && existsSync(join(RUNTIME, 'exiftool', 'exiftool'))

// A 1x1 baseline JPEG. ExifTool reads and writes metadata without decoding pixels.
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  ),
  (c) => c.charCodeAt(0),
)

let engine

beforeAll(async () => {
  if (hasRuntime) engine = await import('../src/backend/engine/exiftool.js')
})

const maybe = hasRuntime ? describe : describe.skip

maybe('real ExifTool engine', () => {
  test('inspect returns file facts and tags', async () => {
    const meta = await engine.inspect(JPEG, 'sample.jpg')
    expect(meta.file).toBeTruthy()
    expect(typeof meta.tags).toBe('object')
    expect(meta.file.type || meta.file.mime).toBeTruthy()
  })

  test('updateTime writes and verifies the capture time with offset', async () => {
    const result = await engine.updateTime(JPEG, 'sample.jpg', '2020:01:02 03:04:05+08:00')
    expect(result.verified).toBe(true)
    expect(result.offsetStored).toBe(true)
    expect(result.after).toBe('2020:01:02 03:04:05+08:00')
    expect(result.data.length).toBeGreaterThan(0)
  })

  test('removeGps clears GPS tags and verifies none remain', async () => {
    const bin = binaries()
    const withGps = await engine.updateTime(JPEG, 'sample.jpg', '2020:01:02 03:04:05')
    // add GPS tags to the written file via the engine binaries
    const { mkdtempSync, writeFileSync, readFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const dir = mkdtempSync(join(tmpdir(), 'gps-'))
    const file = join(dir, 'gps.jpg')
    writeFileSync(file, withGps.data)
    await run(bin.perl, [
      bin.exiftool,
      '-overwrite_original',
      '-GPSLatitude=37.7749',
      '-GPSLatitudeRef=N',
      '-GPSLongitude=122.4194',
      '-GPSLongitudeRef=W',
      file,
    ])
    const bytes = readFileSync(file)
    const removed = await engine.removeGps(bytes, 'gps.jpg')
    expect(removed.verified).toBe(true)
    expect(removed.remaining).toEqual([])
    expect(removed.removed.length).toBeGreaterThan(0)
  })
})

if (!hasRuntime) {
  test('real engine skipped: no bundled runtime', () => {
    expect(hasRuntime).toBe(false)
  })
}
