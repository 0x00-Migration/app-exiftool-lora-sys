import { describe, expect, test } from 'bun:test'
import { composeExif, findDateTime, findOffset, toLocalParts } from '../src/frontend/time.js'

describe('composeExif', () => {
  test('builds a plain EXIF timestamp from datetime-local', () => {
    expect(composeExif('2021-05-04T10:20:30', '')).toBe('2021:05:04 10:20:30')
  })

  test('accepts the space-separated text field form', () => {
    expect(composeExif('2021-05-04 10:20:30', '')).toBe('2021:05:04 10:20:30')
  })

  test('fills seconds when the picker gives only minutes', () => {
    expect(composeExif('2021-05-04T10:20', '')).toBe('2021:05:04 10:20:00')
  })

  test('appends and trims the offset', () => {
    expect(composeExif('2021-05-04T10:20:30', '+08:00')).toBe('2021:05:04 10:20:30+08:00')
    expect(composeExif('2021-05-04T10:20:30', '  +09:00 ')).toBe('2021:05:04 10:20:30+09:00')
  })

  test('returns empty without a date', () => {
    expect(composeExif('', '+08:00')).toBe('')
    expect(composeExif(null, '')).toBe('')
  })
})

describe('toLocalParts', () => {
  test('splits core time and offset', () => {
    expect(toLocalParts('2021:05:04 10:20:30+08:00')).toEqual({
      local: '2021-05-04T10:20:30',
      offset: '+08:00',
    })
  })

  test('handles a missing offset', () => {
    expect(toLocalParts('2021:05:04 10:20:30')).toEqual({
      local: '2021-05-04T10:20:30',
      offset: '',
    })
  })

  test('returns empty parts for nothing', () => {
    expect(toLocalParts(null)).toEqual({ local: '', offset: '' })
    expect(toLocalParts('garbage')).toEqual({ local: '', offset: '' })
  })

  test('round-trips through composeExif', () => {
    const original = '2021:05:04 10:20:30+08:00'
    const parts = toLocalParts(original)
    expect(composeExif(parts.local, parts.offset)).toBe(original)
  })
})

describe('findDateTime', () => {
  test('prefers ExifIFD DateTimeOriginal', () => {
    const tags = {
      'IFD0:DateTimeOriginal': '2000:00:00 00:00:00',
      'ExifIFD:DateTimeOriginal': '2021:05:04 10:20:30',
    }
    expect(findDateTime(tags)).toEqual({ value: '2021:05:04 10:20:30', key: 'ExifIFD:DateTimeOriginal' })
  })

  test('falls back to any non-composite DateTimeOriginal', () => {
    const tags = { 'XMP:DateTimeOriginal': '2019:01:01 00:00:00' }
    expect(findDateTime(tags)?.value).toBe('2019:01:01 00:00:00')
  })

  test('returns null when absent', () => {
    expect(findDateTime({ 'File:FileType': 'JPEG' })).toBeNull()
  })
})

describe('findOffset', () => {
  test('prefers the ExifIFD offset tag', () => {
    const tags = {
      'EXIF:OffsetTimeOriginal': '+01:00',
      'ExifIFD:OffsetTimeOriginal': '-05:00',
    }
    expect(findOffset(tags)).toBe('-05:00')
  })

  test('returns empty when no offset tag is present', () => {
    expect(findOffset({ 'ExifIFD:DateTimeOriginal': '2021:05:04 10:20:30' })).toBe('')
  })
})
