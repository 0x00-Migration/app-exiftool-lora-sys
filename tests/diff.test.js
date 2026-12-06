import { describe, expect, test } from 'bun:test'
import { diffTags } from '../src/frontend/diff.js'

describe('diffTags', () => {
  test('reports changed, added and removed tags', () => {
    const before = {
      'ExifIFD:DateTimeOriginal': '2021:05:04 10:20:30',
      'GPS:GPSLatitude': '37.8',
    }
    const after = {
      'ExifIFD:DateTimeOriginal': '2020:01:01 00:00:00',
      'ExifIFD:OffsetTimeOriginal': '+08:00',
    }
    const diff = diffTags(before, after)
    expect(diff).toEqual([
      { key: 'ExifIFD:DateTimeOriginal', from: '2021:05:04 10:20:30', to: '2020:01:01 00:00:00' },
      { key: 'ExifIFD:OffsetTimeOriginal', from: null, to: '+08:00' },
      { key: 'GPS:GPSLatitude', from: '37.8', to: null },
    ])
  })

  test('ignores File/System/ExifTool/SourceFile keys that change on every write', () => {
    const before = {
      'File:FileModifyDate': '2021:01:01 00:00:00',
      'System:Directory': '/a',
      SourceFile: '/tmp/job-aaaa/photo.jpg',
    }
    const after = {
      'File:FileModifyDate': '2022:02:02 00:00:00',
      'System:Directory': '/b',
      SourceFile: '/tmp/job-bbbb/photo.jpg',
    }
    expect(diffTags(before, after)).toEqual([])
  })

  test('returns empty when nothing changed', () => {
    const tags = { 'EXIF:Make': 'Canon' }
    expect(diffTags(tags, { ...tags })).toEqual([])
  })
})
