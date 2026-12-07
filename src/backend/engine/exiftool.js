import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeExifDateTime } from '../datetime.js'
import { tmpDir } from '../paths.js'
import { binaries, run } from './binaries.js'

const OP_TIMEOUT = 60_000
const MAX_BYTES = 128 * 1024 * 1024

export class EngineError extends Error {
  constructor(code, message, status = 502) {
    super(message)
    this.code = code
    this.status = status
  }
}

function safeName(name) {
  const base = String(name || 'photo')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
  return (base || 'photo').slice(0, 180)
}

async function withTemp(bytes, name, fn) {
  if (!bytes || bytes.length === 0) throw new EngineError('empty', 'No file bytes received', 400)
  if (bytes.length > MAX_BYTES) throw new EngineError('too_large', 'File is too large', 413)
  const dir = mkdtempSync(join(tmpDir(), 'job-'))
  const file = join(dir, safeName(name))
  writeFileSync(file, bytes)
  try {
    return await fn(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function readTags(file) {
  const b = binaries()
  const res = await run(
    b.perl,
    [b.exiftool, '-j', '-G1', '-a', '-charset', 'filename=UTF8', file],
    { timeout: OP_TIMEOUT },
  )
  if (res.code !== 0) {
    throw new EngineError('read_failed', (res.stderr || res.stdout || 'ExifTool read failed').trim())
  }
  let data
  try {
    data = JSON.parse(res.stdout)
  } catch {
    throw new EngineError('parse_failed', 'ExifTool returned unexpected output')
  }
  const obj = Array.isArray(data) ? data[0] : data
  if (!obj || typeof obj !== 'object') {
    throw new EngineError('read_failed', 'ExifTool returned no metadata')
  }
  return obj
}

async function collectWarnings(file) {
  const b = binaries()
  const res = await run(
    b.perl,
    [b.exiftool, '-j', '-validate', '-warning', '-charset', 'filename=UTF8', file],
    { timeout: OP_TIMEOUT },
  )
  // -validate reports validity in JSON; the exit code only says "issues exist".
  try {
    const data = JSON.parse(res.stdout)
    const obj = Array.isArray(data) ? data[0] : data
    if (!obj) return []
    const raw = obj.Warning ?? obj.Error ?? []
    return (Array.isArray(raw) ? raw : [raw])
      .map((line) => String(line).trim())
      .filter(Boolean)
      .slice(0, 50)
  } catch {
    return []
  }
}

// EXIF capture time lives in the ExifIFD group; some formats also carry a
// DateTimeOriginal elsewhere (CIFF, PictureInfo), so prefer the EXIF one.
function dateTimeOriginal(tags) {
  for (const key of [
    'ExifIFD:DateTimeOriginal',
    'EXIF:DateTimeOriginal',
    'IFD0:DateTimeOriginal',
  ]) {
    if (tags[key] !== undefined) return tags[key]
  }
  const key = Object.keys(tags).find(
    (k) => k.endsWith(':DateTimeOriginal') && !/^(CIFF|PictureInfo|FlashPix):/.test(k),
  )
  return key ? tags[key] : null
}

function offsetOriginal(tags) {
  return tags['ExifIFD:OffsetTimeOriginal'] ?? tags['EXIF:OffsetTimeOriginal'] ?? null
}

function composeTime(core, offset) {
  if (!core) return null
  return `${core}${offset || ''}`
}

// Match "GPS" anywhere in the tag name: EXIF uses GPSLatitude, while XMP IPTC
// Extension stores the same coordinates as LocationCreatedGPSLatitude. Composite
// tags are derived from others, so clearing the source tags clears them too.
function geoKeys(tags) {
  return Object.keys(tags).filter((key) => {
    const cut = key.lastIndexOf(':')
    if (cut <= 0) return false
    const group = key.slice(0, cut)
    const tag = key.slice(cut + 1)
    if (group === 'Composite') return false
    return tag.includes('GPS') || tag === 'Location' || tag === 'LocationCreated'
  })
}

function fileFacts(tags, size, name) {
  const width = tags['File:ImageWidth'] ?? tags['EXIF:ExifImageWidth'] ?? tags['PNG:ImageWidth']
  const height = tags['File:ImageHeight'] ?? tags['EXIF:ExifImageHeight'] ?? tags['PNG:ImageHeight']
  return {
    name,
    size,
    type: tags['File:FileType'] ?? null,
    mime: tags['File:MIMEType'] ?? null,
    width: width ?? null,
    height: height ?? null,
  }
}

export async function inspect(bytes, name) {
  return withTemp(bytes, name, async (file) => {
    const tags = await readTags(file)
    const warnings = await collectWarnings(file)
    const position = await readPosition(file, tags)
    return { file: fileFacts(tags, bytes.length, name), tags, warnings, position }
  })
}

// Decimal coordinates, for linking out to a map. ExifTool's normal display is
// degrees/minutes/seconds text, so ask for -n only when GPS tags are present.
// EXIF stores the hemisphere separately in the Ref tags; IPTC-Ext coordinates
// are already signed.
async function readPosition(file, tags) {
  const hasGps = Object.keys(tags).some((key) => key.slice(key.lastIndexOf(':') + 1).includes('GPS'))
  if (!hasGps) return null
  const b = binaries()
  const res = await run(
    b.perl,
    [
      b.exiftool,
      '-j',
      '-n',
      '-charset',
      'filename=UTF8',
      '-GPSLatitude',
      '-GPSLatitudeRef',
      '-GPSLongitude',
      '-GPSLongitudeRef',
      '-XMP-iptcExt:LocationCreatedGPSLatitude',
      '-XMP-iptcExt:LocationCreatedGPSLongitude',
      file,
    ],
    { timeout: OP_TIMEOUT },
  )
  if (res.code !== 0) return null
  try {
    const obj = JSON.parse(res.stdout)?.[0]
    const exifLat = Number(obj?.GPSLatitude)
    const exifLon = Number(obj?.GPSLongitude)
    let lat = Number.isFinite(exifLat) ? exifLat : Number(obj?.LocationCreatedGPSLatitude)
    let lon = Number.isFinite(exifLon) ? exifLon : Number(obj?.LocationCreatedGPSLongitude)
    if (Number.isFinite(exifLat)) {
      if (String(obj?.GPSLatitudeRef || '').toUpperCase() === 'S') lat = -Math.abs(lat)
      if (String(obj?.GPSLongitudeRef || '').toUpperCase() === 'W') lon = -Math.abs(lon)
    }
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null
  } catch {
    return null
  }
}

export async function updateTime(bytes, name, datetimeInput) {
  const value = normalizeExifDateTime(datetimeInput)
  if (!value) {
    throw new EngineError(
      'invalid_datetime',
      'Capture time must be YYYY:MM:DD HH:MM:SS with an optional +HH:MM or -HH:MM offset',
      400,
    )
  }
  const core = value.replace(/[+-]\d{2}:\d{2}$/, '')
  const offset = value === core ? null : value.slice(core.length)
  return withTemp(bytes, name, async (file) => {
    const beforeTags = await readTags(file)
    const before = composeTime(dateTimeOriginal(beforeTags), offsetOriginal(beforeTags))
    const b = binaries()
    const args = [
      b.exiftool,
      '-overwrite_original',
      '-charset',
      'filename=UTF8',
      `-DateTimeOriginal=${core}`,
    ]
    // EXIF DateTimeOriginal has no timezone field; the offset lives in a
    // companion tag. An empty value clears an offset the file already had, so
    // the stored time always matches what the caller asked for.
    args.push(`-OffsetTimeOriginal=${offset ?? ''}`)
    args.push(file)
    const res = await run(b.perl, args, { timeout: OP_TIMEOUT })
    if (res.code !== 0) {
      throw new EngineError('write_failed', (res.stderr || res.stdout).trim())
    }
    const afterTags = await readTags(file)
    const afterCore = dateTimeOriginal(afterTags)
    const afterOffset = offsetOriginal(afterTags) || null
    const after = composeTime(afterCore, afterOffset)
    const warnings = await collectWarnings(file)
    const verified = afterCore === core
    const offsetStored = afterOffset === (offset || null)
    return { before, after, verified, offsetStored, warnings, data: readFileSync(file) }
  })
}

export async function removeGps(bytes, name) {
  return withTemp(bytes, name, async (file) => {
    const beforeTags = await readTags(file)
    const beforeGps = geoKeys(beforeTags)
    const b = binaries()
    // Clear the whole EXIF GPS IFD and also any GPS tags stored in XMP/IPTC.
    const args = [b.exiftool, '-overwrite_original', '-charset', 'filename=UTF8', '-GPS:all=']
    for (const key of beforeGps) {
      if (!key.startsWith('GPS:')) args.push(`-${key}=`)
    }
    args.push(file)
    const res = await run(b.perl, args, { timeout: OP_TIMEOUT })
    if (res.code !== 0) {
      throw new EngineError('write_failed', (res.stderr || res.stdout).trim())
    }
    const afterTags = await readTags(file)
    const remaining = geoKeys(afterTags)
    const warnings = await collectWarnings(file)
    return {
      removed: beforeGps.filter((key) => !remaining.includes(key)),
      remaining,
      verified: remaining.length === 0,
      warnings,
      data: readFileSync(file),
    }
  })
}
