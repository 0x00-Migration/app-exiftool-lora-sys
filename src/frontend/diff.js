// Pure tag-diff helper, kept free of DOM and acde modules so tests can import it.

// Tags whose values change just because the file was written — noise for a
// user-facing "what changed" view. SourceFile is emitted ungrouped (-G1) and
// always points at the backend temp copy, so it never reflects user intent.
const IGNORE = /^(SourceFile$|SourceFile:|File:|System:|ExifTool:)/

export function diffTags(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})])
  const out = []
  for (const key of keys) {
    if (IGNORE.test(key)) continue
    const from = before?.[key]
    const to = after?.[key]
    if (from === to) continue
    out.push({ key, from: from === undefined ? null : from, to: to === undefined ? null : to })
  }
  out.sort((a, b) => a.key.localeCompare(b.key))
  return out
}
