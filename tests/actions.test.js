import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test'

// The action handlers are the 总管 entry point. They are not covered by the UI
// tests, so this file drives them with a fake acde:fs and a fake backend to pin
// the contract: the engine operation name, the granted root, and the versioned
// write-back. A wrong argument in the applyEdit call is invisible in the UI but
// breaks every action, which is what happened once already.

const files = new Map()
const writes = []
const updateOps = []

const fs = {
  readBytes: async (root, path) => {
    const bytes = files.get(`${root}/${path}`) ?? new Uint8Array([1, 2, 3])
    return { data: bytes, version: 'v1', size: bytes.length, modifiedMs: 0 }
  },
  writeFile: async (root, path, bytes, options) => {
    writes.push({ root, path, bytes, options })
    files.set(`${root}/${path}`, bytes)
  },
  list: async (root, path) => ({
    entries: [
      { kind: 'file', name: 'alpha.jpg', size: 3 },
      { kind: 'file', name: 'notes.txt', size: 1 },
    ],
  }),
}

mock.module('acde:fs', () => ({ fs }))

const handlers = new Map()
mock.module('acde:actions', () => ({
  actions: { handle: (name, handler) => handlers.set(name, handler) },
}))

const originalFetch = globalThis.fetch
let engineVerified = true

function json(body) {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
}

beforeAll(async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), 'http://localhost')
    if (url.pathname === '/api/update') {
      updateOps.push(url.searchParams.get('op'))
      return json({
        ok: true,
        verified: engineVerified,
        offsetStored: true,
        before: '2001:02:03 04:05:06+00:00',
        after: '2022:05:06 07:08:09+00:00',
        removed: ['GPS:GPSLatitude'],
        warnings: [],
        data: btoa('x'),
      })
    }
    if (url.pathname === '/api/inspect') {
      return json({ file: { name: 'alpha.jpg' }, tags: {}, warnings: [] })
    }
    return json({ error: { code: 'not_found', message: 'no route' } })
  }
  const { registerActions } = await import('../src/frontend/actions.js')
  expect(await registerActions()).toBe(true)
})

afterAll(() => {
  globalThis.fetch = originalFetch
})

function clear() {
  writes.length = 0
  updateOps.length = 0
}

describe('actions', () => {
  test('set_capture_time sends the datetime operation and writes inside the root', async () => {
    clear()
    const result = await handlers.get('set_capture_time')({
      path: 'alpha.jpg',
      datetime: '2022-05-06 07:08:09',
    })

    expect(result.ok).toBe(true)
    expect(updateOps).toEqual(['datetime'])
    expect(writes.at(-1)).toMatchObject({
      root: 'pictures',
      path: 'alpha.jpg',
      options: { ifVersion: 'v1' },
    })
    expect(result.output.after).toBe('2022:05:06 07:08:09+00:00')
  })

  test('remove_gps sends the gps operation and reports the removed tags', async () => {
    clear()
    const result = await handlers.get('remove_gps')({ root: 'work', path: 'trip/alpha.jpg' })

    expect(result.ok).toBe(true)
    expect(updateOps).toEqual(['gps'])
    expect(writes.at(-1)).toMatchObject({ root: 'work', path: 'trip/alpha.jpg' })
    expect(result.output.removed).toEqual(['GPS:GPSLatitude'])
  })

  test('batch_process with a path list edits every image and skips nothing silently', async () => {
    clear()
    const result = await handlers.get('batch_process')({
      operation: 'set_capture_time',
      datetime: '2023-01-02 03:04:05',
      paths: ['alpha.jpg', 'beta.jpg'],
    })

    expect(result.ok).toBe(true)
    expect(updateOps).toEqual(['datetime', 'datetime'])
    expect(result.output).toMatchObject({ total: 2, succeeded: 2, failed: 0 })
    expect(result.output.results.map((item) => item.name)).toEqual(['alpha.jpg', 'beta.jpg'])
  })

  test('batch_process with a directory uses the folder listing and filters non-images', async () => {
    clear()
    const result = await handlers.get('batch_process')({
      operation: 'remove_gps',
      directory: '',
    })

    expect(result.ok).toBe(true)
    expect(updateOps).toEqual(['gps'])
    expect(result.output.results.map((item) => item.name)).toEqual(['alpha.jpg'])
  })

  test('does not write when the engine did not verify the change', async () => {
    clear()
    engineVerified = false
    try {
      const result = await handlers.get('set_capture_time')({
        path: 'alpha.jpg',
        datetime: '2022-05-06 07:08:09',
      })
      expect(result.error.code).toBe('not_verified')
      expect(writes.length).toBe(0)
    } finally {
      engineVerified = true
    }
  })

  test('rejects absolute paths and unknown arguments', async () => {
    clear()
    const absolute = await handlers.get('inspect_photo')({ path: '/etc/passwd' })
    const unknown = await handlers.get('inspect_photo')({ path: 'alpha.jpg', mode: 'x' })

    expect(absolute.error.code).toBe('bad_args')
    expect(unknown.error.code).toBe('bad_args')
    expect(updateOps).toEqual([])
  })
})
