import { inspect, removeGps, updateTime } from './backend/engine/exiftool.js'
import { binaries, run } from './backend/engine/binaries.js'
import { backupDir } from './backend/paths.js'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 128 * 1024 * 1024

function safeBackupName(name) {
  const base = String(name || 'photo').split(/[\\/]/).pop().replace(/[\u0000-\u001f]/g, '').trim()
  return (base || 'photo').slice(0, 180)
}

// Keep the original bytes in the app data folder before handing back a modified
// copy, so a bad edit can be undone without touching the user's folder.
function keepBackup(name, bytes) {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    writeFileSync(join(backupDir(), `${stamp}__${safeBackupName(name)}`), bytes)
  } catch {
    // A failed backup must not block the edit; the user still holds the original.
  }
}

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function fail(code, message, status = 400) {
  return json({ error: { code, message } }, status)
}

async function readUpload(request) {
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.length === 0) throw Object.assign(new Error('No file bytes received'), { code: 'empty', status: 400 })
  if (bytes.length > MAX_BYTES) throw Object.assign(new Error('File is too large'), { code: 'too_large', status: 413 })
  const raw = request.headers.get('x-filename') || 'photo'
  let name = raw
  try {
    name = decodeURIComponent(raw)
  } catch {
    // keep raw header if it is not URI-encoded
  }
  return { bytes, name }
}

let versionPromise
function engineVersion() {
  // Cache a successful probe; re-probe after a failure so a late-mounted
  // runtime (or a transient error) can still come up without a reload.
  if (versionPromise) return versionPromise
  versionPromise = (async () => {
    try {
      const b = binaries()
      const perl = await run(b.perl, ['-v'], { timeout: 10_000 })
      const et = await run(b.perl, [b.exiftool, '-ver'], { timeout: 10_000 })
      const perlVersion = perl.stdout.match(/v(\d+\.\d+\.\d+)/)?.[1] ?? null
      return { ok: true, perl: perlVersion, exiftool: et.stdout.trim() || null }
    } catch (error) {
      versionPromise = undefined
      return { ok: false, error: error.message }
    }
  })()
  return versionPromise
}

async function route(request) {
  const url = new URL(request.url)

  if (url.pathname === '/api/health' && request.method === 'GET') {
    return json(await engineVersion())
  }

  if (url.pathname === '/api/inspect' && request.method === 'POST') {
    const { bytes, name } = await readUpload(request)
    const result = await inspect(bytes, name)
    return json({ ok: true, ...result })
  }

  if (url.pathname === '/api/update' && request.method === 'POST') {
    const op = url.searchParams.get('op')
    const { bytes, name } = await readUpload(request)
    if (op === 'datetime') {
      const r = await updateTime(bytes, name, url.searchParams.get('datetime') || '')
      keepBackup(name, bytes)
      return json({
        ok: true,
        before: r.before,
        after: r.after,
        verified: r.verified,
        offsetStored: r.offsetStored,
        warnings: r.warnings,
        data: Buffer.from(r.data).toString('base64'),
      })
    }
    if (op === 'gps') {
      const r = await removeGps(bytes, name)
      keepBackup(name, bytes)
      return json({
        ok: true,
        removed: r.removed,
        remaining: r.remaining,
        verified: r.verified,
        warnings: r.warnings,
        data: Buffer.from(r.data).toString('base64'),
      })
    }
    return fail('bad_op', 'Unknown update operation', 400)
  }

  return fail('not_found', 'Not found', 404)
}

export default {
  fetch(request) {
    return route(request).catch((error) =>
      fail(error.code || 'internal', error.message || 'Internal error', error.status || 500),
    )
  },
}
