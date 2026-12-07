import { fs } from 'acde:fs'
import { inspectPhoto, updatePhoto } from './api.js'

const IMAGE_EXT = /\.(jpe?g|jpe|png|gif|webp|tiff?|bmp|tga|heic|heif|avif|cr2|cr3|nef|nrw|arw|sr2|dng|orf|rw2|raf|pef|srw|3fr|rwl|iiq|mos|mrw|x3f)$/i

export function basename(path) {
  const parts = String(path).split(/[\\/]/)
  return parts[parts.length - 1] || String(path)
}

export function isImageName(name) {
  return IMAGE_EXT.test(name)
}

function sameBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

// A photo source is a granted root id plus a path inside it: the Pictures place,
// the app's private folder, or a folder the user picked. Dopame hands regular
// apps roots and paths relative to them, never absolute host paths, so every
// read and write goes through acde:fs.
export function sourceKey(source) {
  return `${source.root}\u0000${source.path}`
}

export function sourceName(source) {
  return basename(source.path)
}

export async function readSource(source) {
  return fs.readBytes(source.root, source.path)
}

// Facts about the real file, for replacing the temp copy's System tags.
function sourceFacts(source, data) {
  const cut = source.path.lastIndexOf('/')
  return {
    name: sourceName(source),
    size: data.size,
    modifiedMs: data.modifiedMs,
    displayPath: `${source.root}/${source.path}`,
    directory: cut > 0 ? source.path.slice(0, cut) : null,
  }
}

export function inspectSource(source, data) {
  return inspectPhoto(sourceName(source), data.data, sourceFacts(source, data))
}

// List the image files directly inside a root folder (non-recursive).
export async function listFolder(root, path = '') {
  const { entries } = await fs.list(root, path)
  return entries
    .filter((entry) => entry.kind === 'file' && isImageName(entry.name))
    .map((entry) => ({
      source: { root, path: path ? `${path}/${entry.name}` : entry.name },
      name: entry.name,
      size: entry.size,
    }))
}

// Collect image files under a named place root (e.g. Pictures) without a chooser.
// Places can be nested (Year/Month folders), so walk a few levels deep and stop
// at a cap to keep a huge library from flooding the list.
export async function listPlace(rootId, { maxDepth = 3, limit = 500 } = {}) {
  const found = []
  async function walk(rel, depth) {
    const { entries } = await fs.list(rootId, rel)
    for (const entry of entries) {
      if (found.length >= limit) return
      const child = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.kind === 'directory') {
        if (depth < maxDepth) await walk(child, depth + 1)
      } else if (entry.kind === 'file' && isImageName(entry.name)) {
        found.push({ source: { root: rootId, path: child }, name: entry.name, size: entry.size })
      }
    }
  }
  await walk('', 0)
  return found
}

// Read fresh bytes, run the engine, write back with a version check, then read
// again so the returned metadata describes the file actually on disk. The
// re-read must be byte-identical to the verified result; a short write or a
// transformation on the way to disk is a failure, not a success.
// Nothing is written unless the engine verified the change landed.
export async function applyEdit(source, op, datetime) {
  const before = await readSource(source)
  const result = await updatePhoto(sourceName(source), before.data, op, { datetime })

  if (!result.verified) {
    return { ok: false, code: 'not_verified', detail: result }
  }

  await fs.writeFile(source.root, source.path, result.bytes, { ifVersion: before.version })

  const after = await readSource(source)
  if (!sameBytes(after.data, result.bytes)) {
    throw new Error('The file on disk does not match the verified result')
  }
  const meta = await inspectSource(source, after)

  return {
    ok: true,
    meta,
    bytes: after.data,
    version: after.version,
    size: after.size,
    verified: result.verified,
    offsetStored: result.offsetStored ?? true,
    before: result.before ?? null,
    after: result.after ?? null,
    removed: result.removed ?? null,
    remaining: result.remaining ?? null,
    warnings: result.warnings ?? [],
    beforeBytes: before.data,
    beforeVersion: before.version,
  }
}

// Put previously-read bytes back (undo). Version-checked so a concurrent change
// is not silently overwritten, then re-read and re-inspect the file. The re-read
// must match the bytes we restored before undo reports success.
export async function restoreBytes(source, bytes, version) {
  await fs.writeFile(source.root, source.path, bytes, { ifVersion: version })
  const after = await readSource(source)
  if (!sameBytes(after.data, bytes)) {
    throw new Error('The restored file does not match the saved bytes')
  }
  const meta = await inspectSource(source, after)
  return { ok: true, meta, bytes: after.data, version: after.version, size: after.size }
}
