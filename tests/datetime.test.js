import { describe, expect, test } from 'bun:test'
import { normalizeExifDateTime } from '../src/backend/datetime.js'

describe('normalizeExifDateTime', () => {
  test('keeps a canonical EXIF timestamp', () => {
    expect(normalizeExifDateTime('2021:05:04 10:20:30')).toBe('2021:05:04 10:20:30')
  })

  test('keeps a timezone offset', () => {
    expect(normalizeExifDateTime('2021:05:04 10:20:30+08:00')).toBe('2021:05:04 10:20:30+08:00')
    expect(normalizeExifDateTime('2021:05:04 10:20:30-05:00')).toBe('2021:05:04 10:20:30-05:00')
  })

  test('accepts the ISO-ish form and normalizes it', () => {
    expect(normalizeExifDateTime('2021-05-04T10:20:30')).toBe('2021:05:04 10:20:30')
  })

  test('rejects out-of-range fields', () => {
    expect(normalizeExifDateTime('2021:13:04 10:20:30')).toBeNull()
    expect(normalizeExifDateTime('2021:05:32 10:20:30')).toBeNull()
    expect(normalizeExifDateTime('2021:05:04 24:00:00')).toBeNull()
    expect(normalizeExifDateTime('2021:05:04 10:60:00')).toBeNull()
    expect(normalizeExifDateTime('2021:05:04 10:20:60')).toBeNull()
  })

  test('rejects an impossible calendar day instead of rolling over', () => {
    expect(normalizeExifDateTime('2021:02:29 00:00:00')).toBeNull()
    expect(normalizeExifDateTime('2024:02:29 00:00:00')).toBe('2024:02:29 00:00:00')
  })

  test('rejects malformed or non-string input', () => {
    expect(normalizeExifDateTime('')).toBeNull()
    expect(normalizeExifDateTime('not a date')).toBeNull()
    expect(normalizeExifDateTime('2021:05:04 10:20:30+0800')).toBeNull()
    expect(normalizeExifDateTime(null)).toBeNull()
    expect(normalizeExifDateTime(undefined)).toBeNull()
    expect(normalizeExifDateTime(20210504)).toBeNull()
  })

  test('rejects an impossible offset', () => {
    expect(normalizeExifDateTime('2021:05:04 10:20:30+15:00')).toBeNull()
    expect(normalizeExifDateTime('2021:05:04 10:20:30+08:60')).toBeNull()
  })
})
