// The page and the action handlers talk to the backend through these helpers,
// so both follow one response contract.

// The Dopame runtime can hand body chunks to the page but never signal the end
// of the stream, so response.json()/arrayBuffer() may wait forever. Reading the
// declared content length ends the body at the right byte. Responses without a
// length fall back to the runtime's own reader.
export async function readResponseBytes(response) {
  const header = response.headers.get('content-length')
  const length = header === null ? NaN : Number(header)
  if (!response.body || !Number.isFinite(length) || length < 0) {
    return new Uint8Array(await response.arrayBuffer())
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  while (total < length) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.length
  }
  try {
    reader.cancel()?.catch(() => {})
  } catch {
    // The bytes are already read; a runtime without cancel support is fine.
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

async function readJson(response) {
  const text = new TextDecoder().decode(await readResponseBytes(response))
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    data = { error: { code: 'bad_response', message: `HTTP ${response.status}` } }
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `HTTP ${response.status}`)
    error.code = data?.error?.code || 'http_error'
    error.status = response.status
    error.data = data
    throw error
  }
  return data
}

function base64ToBytes(b64) {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function health() {
  return readJson(await fetch('/api/health'))
}

// The engine runs on a temporary copy, so ExifTool's System tags describe that
// copy: its random directory, its creation time, its file name. Replace them
// with the facts of the file the user opened so the metadata view does not show
// an internal path or a timestamp that belongs to the copy.
export function withRealFileFacts(meta, facts) {
  if (!facts) return meta
  const tags = meta.tags
  for (const key of Object.keys(tags)) {
    if (key === 'SourceFile' || key.startsWith('System:')) delete tags[key]
  }
  if (facts.name) tags['System:FileName'] = facts.name
  if (Number.isFinite(facts.size)) tags['System:FileSize'] = `${facts.size} bytes`
  if (Number.isFinite(facts.modifiedMs)) tags['System:FileModifyDate'] = exifTime(facts.modifiedMs)
  if (facts.displayPath) tags.SourceFile = facts.displayPath
  if (facts.directory) tags['System:Directory'] = facts.directory
  return meta
}

// ExifTool's date format: 2026:12:06 17:54:00+08:00.
function exifTime(ms) {
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  const offset = -d.getTimezoneOffset()
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return (
    `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  )
}

// Send one photo's bytes to the engine; the name only matters for the temp file.
export async function inspectPhoto(name, bytes, facts) {
  const response = await fetch('/api/inspect', {
    method: 'POST',
    headers: { 'x-filename': encodeURIComponent(name || 'photo') },
    body: bytes,
  })
  return withRealFileFacts(await readJson(response), facts)
}

// op is 'datetime' (needs datetime) or 'gps'. Returns the new bytes plus proof
// of what changed, so the caller can write back and verify on the real file.
export async function updatePhoto(name, bytes, op, { datetime } = {}) {
  const query = new URLSearchParams({ op })
  if (datetime) query.set('datetime', datetime)
  const response = await fetch(`/api/update?${query.toString()}`, {
    method: 'POST',
    headers: { 'x-filename': encodeURIComponent(name || 'photo') },
    body: bytes,
  })
  const data = await readJson(response)
  data.bytes = base64ToBytes(data.data)
  delete data.data
  return data
}
