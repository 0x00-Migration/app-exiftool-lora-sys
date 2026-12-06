// Pure helpers for the capture-time field. Kept free of DOM and acde modules so
// the UI and the tests share one implementation.

// "2021:05:04 10:20:30+08:00" -> { local: "2021-05-04T10:20:30", offset: "+08:00" }
export function toLocalParts(exifValue) {
  if (!exifValue) return { local: '', offset: '' }
  const offsetMatch = String(exifValue).match(/([+-]\d{2}:\d{2})$/)
  const offset = offsetMatch ? offsetMatch[1] : ''
  const core = offset ? exifValue.slice(0, -offset.length) : exifValue
  const match = core.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/)
  if (!match) return { local: '', offset }
  const [, y, mo, d, h, mi, s] = match
  return { local: `${y}-${mo}-${d}T${h}:${mi}:${s}`, offset }
}

// datetime input value + offset input -> EXIF string the engine validates.
// The value can arrive with a "T" (native picker) or a space (text field).
export function composeExif(localValue, offsetValue) {
  if (!localValue) return ''
  const [date, time] = String(localValue).trim().split(/[ T]/)
  if (!date || !time) return ''
  const fullTime = time.length === 5 ? `${time}:00` : time
  const core = `${date.replaceAll('-', ':')} ${fullTime}`
  const offset = (offsetValue || '').trim()
  return offset ? core + offset : core
}

// Prefer the EXIF capture time, then any non-composite DateTimeOriginal.
export function findDateTime(tags) {
  const preferred = ['ExifIFD:DateTimeOriginal', 'EXIF:DateTimeOriginal', 'IFD0:DateTimeOriginal']
  for (const key of preferred) if (tags[key] !== undefined) return { value: tags[key], key }
  const key = Object.keys(tags).find(
    (k) => k.endsWith(':DateTimeOriginal') && !/^(CIFF|PictureInfo|FlashFxp|FlashPix):/.test(k),
  )
  return key ? { value: tags[key], key } : null
}

// The timezone offset is stored in its own tag, not appended to DateTimeOriginal.
export function findOffset(tags) {
  const preferred = [
    'ExifIFD:OffsetTimeOriginal',
    'EXIF:OffsetTimeOriginal',
    'ExifIFD:OffsetTimeDigitized',
    'EXIF:OffsetTimeDigitized',
  ]
  for (const key of preferred) {
    if (tags[key] !== undefined && tags[key] !== '') return tags[key]
  }
  return ''
}
