// ExifTool stores DateTimeOriginal as "YYYY:MM:DD HH:MM:SS" with an optional
// "+HH:MM"/"-HH:MM" offset. The UI and the actions both pass values through
// here so the engine never receives an ambiguous or malformed time.
const PATTERN = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})([+-]\d{2}:\d{2})?$/

export function normalizeExifDateTime(value) {
  if (typeof value !== 'string') return null
  const match = value.trim().match(PATTERN)
  if (!match) return null
  const [, year, month, day, hour, minute, second, offset] = match
  const y = Number(year)
  const mo = Number(month)
  const d = Number(day)
  const h = Number(hour)
  const mi = Number(minute)
  const s = Number(second)
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null
  // Reject impossible days such as 2021:02:30 instead of silently rolling over.
  const check = new Date(Date.UTC(y, mo - 1, d, h, mi, s))
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return null
  }
  if (offset && !isValidOffset(offset)) return null
  return `${year}:${month}:${day} ${hour}:${minute}:${second}${offset ?? ''}`
}

function isValidOffset(offset) {
  const m = offset.match(/^([+-])(\d{2}):(\d{2})$/)
  if (!m) return false
  return Number(m[2]) <= 14 && Number(m[3]) < 60
}
