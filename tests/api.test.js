import { describe, expect, test } from 'bun:test'
import { withRealFileFacts } from '../src/frontend/api.js'

// The engine sees a temporary copy; these tags must describe the user's file.
function tempMeta() {
  return {
    tags: {
      SourceFile: '/tmp/job-abc123/photo.jpg',
      'System:FileName': 'photo.jpg',
      'System:Directory': '/tmp/job-abc123',
      'System:FileSize': '12 bytes',
      'System:FileModifyDate': '2026:12:06 17:54:00+08:00',
      'File:FileType': 'JPEG',
      'ExifIFD:DateTimeOriginal': '2001:02:03 04:05:06',
    },
  }
}

describe('withRealFileFacts', () => {
  test('replaces the temp copy System tags with the real file facts', () => {
    const meta = withRealFileFacts(tempMeta(), {
      name: 'alpha.jpg',
      size: 354,
      modifiedMs: Date.UTC(2020, 1, 29, 9, 15, 0),
      displayPath: 'pictures/alpha.jpg',
      directory: '2020',
    })

    expect(meta.tags.SourceFile).toBe('pictures/alpha.jpg')
    expect(meta.tags['System:FileName']).toBe('alpha.jpg')
    expect(meta.tags['System:FileSize']).toBe('354 bytes')
    expect(meta.tags['System:Directory']).toBe('2020')
    expect(meta.tags['System:FileModifyDate']).toMatch(
      /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/,
    )
    // Engine tags that do describe the bytes stay untouched.
    expect(meta.tags['File:FileType']).toBe('JPEG')
    expect(meta.tags['ExifIFD:DateTimeOriginal']).toBe('2001:02:03 04:05:06')
  })

  test('omits a directory it does not know', () => {
    const meta = withRealFileFacts(tempMeta(), {
      name: 'alpha.jpg',
      size: 354,
      modifiedMs: Date.UTC(2020, 1, 29, 9, 15, 0),
      displayPath: 'alpha.jpg',
      directory: null,
    })

    expect(meta.tags['System:Directory']).toBeUndefined()
    expect(meta.tags.SourceFile).toBe('alpha.jpg')
  })

  test('leaves the response alone when no facts are given', () => {
    const meta = withRealFileFacts(tempMeta(), undefined)
    expect(meta.tags.SourceFile).toBe('/tmp/job-abc123/photo.jpg')
  })
})
