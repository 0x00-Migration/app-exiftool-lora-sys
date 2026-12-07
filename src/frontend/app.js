import { fs } from 'acde:fs'
import { t } from '../i18n.js'
import { health } from './api.js'
import { applyEdit, inspectSource, listFolder, listPlace, readSource, restoreBytes, sourceKey } from './operations.js'
import { diffTags } from './diff.js'
import { composeExif, findDateTime, findOffset, toLocalParts } from './time.js'

const GROUP_ORDER = [
  'File', 'EXIF', 'ExifIFD', 'GPS', 'Composite', 'IPTC', 'XMP', 'XMP-dc',
  'XMP-photoshop', 'XMP-xmp', 'MakerNotes', 'JFIF', 'PNG', 'QuickTime', 'ICC_Profile',
]

const state = {
  items: [],
  active: -1,
  busy: false,
  cancel: false,
  previewUrl: null,
}

let current = null // { bytes, version, meta } for the active photo
let loadToken = 0

const $ = (id) => document.getElementById(id)
const dom = {
  empty: $('empty'),
  workspace: $('workspace'),
  fileList: $('file-list'),
  count: $('count'),
  previewWrap: $('preview-wrap'),
  facts: $('facts'),
  warnings: $('warnings'),
  warningsList: $('warnings-list'),
  changes: $('changes'),
  changesList: $('changes-list'),
  undo: $('undo'),
  dt: $('dt'),
  offset: $('offset'),
  saveTime: $('save-time'),
  removeGps: $('remove-gps'),
  gpsSummary: $('gps-summary'),
  gpsMap: $('gps-map'),
  search: $('search'),
  metaGroups: $('meta-groups'),
  batchbar: $('batchbar'),
  batchOp: $('batch-op'),
  batchDtField: $('batch-dt-field'),
  batchOffsetField: $('batch-offset-field'),
  batchDt: $('batch-dt'),
  batchOffset: $('batch-offset'),
  batchRun: $('batch-run'),
  batchCancel: $('batch-cancel'),
  progress: $('progress'),
  progressText: $('progress-text'),
  batchResults: $('batch-results'),
  status: $('status'),
  engine: $('engine'),
}

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`
}

function setStatus(text) {
  dom.status.textContent = text || ''
}

function tagByNames(tags, names) {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(tags, name)) return tags[name]
  }
  const suffixes = names.map((n) => n.slice(n.lastIndexOf(':') + 1))
  for (const suffix of suffixes) {
    const key = Object.keys(tags).find((k) => k.slice(k.lastIndexOf(':') + 1) === suffix)
    if (key !== undefined) return tags[key]
  }
  return null
}

function gpsKeys(tags) {
  return Object.keys(tags).filter((key) => {
    const cut = key.lastIndexOf(':')
    if (cut <= 0) return false
    const group = key.slice(0, cut)
    const tag = key.slice(cut + 1)
    if (group === 'Composite') return false
    // XMP IPTC Extension names coordinates LocationCreatedGPSLatitude, so match
    // GPS anywhere in the tag, not only at the start.
    return tag.includes('GPS') || tag === 'Location' || tag === 'LocationCreated'
  })
}

// ---------------------------------------------------------------------------
// engine health
// ---------------------------------------------------------------------------

async function checkEngine() {
  dom.engine.textContent = t('status.checking')
  dom.engine.className = 'engine'
  try {
    const info = await health()
    if (info.exiftool) {
      dom.engine.textContent = t('status.engineReady', { exiftool: info.exiftool })
      dom.engine.className = 'engine ok'
    } else {
      dom.engine.textContent = t('status.engineMissing')
      dom.engine.className = 'engine bad'
    }
  } catch {
    dom.engine.textContent = t('status.engineMissing')
    dom.engine.className = 'engine bad'
  }
}

// ---------------------------------------------------------------------------
// loading photos
// ---------------------------------------------------------------------------

// A picked folder becomes a writable root, so its files are listed and written
// through acde:fs with the same version checks the Pictures place uses. The
// runtime names the root after the folder; it is not a place or the app's own
// private folder, which are matched out by source.
async function addFromFolder() {
  if (state.busy) return
  if (typeof window.showDirectoryPicker !== 'function') {
    setStatus(t('status.noPicker'))
    return
  }
  // Remember the roots before the picker so the folder just granted can be
  // told apart from an older root with the same label.
  let knownRoots = []
  try {
    knownRoots = await fs.roots()
  } catch {
    knownRoots = []
  }
  let handle
  try {
    handle = await window.showDirectoryPicker({ mode: 'readwrite' })
  } catch (error) {
    setStatus(error.name === 'AbortError' ? t('status.pickedNone') : error.message)
    return
  }
  setStatus(t('status.loading'))
  try {
    const roots = await fs.roots()
    const candidates = roots.filter(
      (candidate) =>
        candidate.mode === 'writable' &&
        candidate.source !== 'place' &&
        candidate.source !== 'private',
    )
    const known = new Set(knownRoots.map((root) => root.id))
    const fresh = candidates.filter((root) => !known.has(root.id))
    const root =
      (fresh.length === 1 ? fresh[0] : null) ??
      candidates.find((candidate) => candidate.label === handle.name)
    if (!root) throw new Error(t('status.noRoot', { name: handle.name }))
    const found = await listFolder(root.id)
    if (found.length === 0) {
      setStatus(t('status.folderEmpty'))
      return
    }
    await addResolved(found)
  } catch (error) {
    setStatus(t('status.inspectFailed', { error: error.message }))
  }
}

// Open the photos in the declared place roots (e.g. Pictures) without a chooser.
async function addFromPlace() {
  if (state.busy) return
  setStatus(t('status.loading'))
  try {
    const roots = await fs.roots()
    const places = roots.filter((root) => root.source === 'place' && root.mode !== 'unavailable')
    if (places.length === 0) {
      setStatus(t('status.noPlaces'))
      return
    }
    const found = []
    for (const place of places) found.push(...(await listPlace(place.id)))
    if (found.length === 0) {
      setStatus(t('status.placeEmpty'))
      return
    }
    await addResolved(found)
  } catch (error) {
    setStatus(t('status.inspectFailed', { error: error.message }))
  }
}

async function addResolved(entries) {
  const existing = new Set(state.items.map((item) => sourceKey(item.source)))
  let firstNew = -1
  for (const entry of entries) {
    const key = sourceKey(entry.source)
    if (existing.has(key)) continue
    existing.add(key)
    state.items.push({
      source: entry.source,
      name: entry.name,
      size: entry.size ?? null,
      state: 'idle',
      error: null,
      meta: null,
    })
    if (firstNew === -1) firstNew = state.items.length - 1
  }
  if (state.items.length === 0) {
    setStatus(t('status.pickedNone'))
    return
  }
  renderChrome()
  renderList()
  if (firstNew !== -1) await select(firstNew)
  else if (state.active === -1) await select(0)
}

function clearAll() {
  state.items = []
  state.active = -1
  current = null
  loadToken++
  revokePreview()
  renderChrome()
  renderList()
  renderEmptyStage()
  dom.batchResults.replaceChildren()
  setStatus('')
}

// ---------------------------------------------------------------------------
// selection and inspection
// ---------------------------------------------------------------------------

async function select(index) {
  if (state.busy) return
  if (index < 0 || index >= state.items.length) return
  state.active = index
  renderList()
  const token = ++loadToken
  const item = state.items[index]
  setStatus(t('status.loading'))
  try {
    const data = await readSource(item.source)
    if (token !== loadToken) return
    const meta = await inspectSource(item.source, data)
    if (token !== loadToken) return
    current = { bytes: data.data, version: data.version, meta, diff: item.diff || [] }
    item.size = data.size
    item.meta = meta
    item.state = 'ready'
    item.error = null
    renderStage()
    renderList()
    setStatus(t('status.loaded', { name: item.name }))
  } catch (error) {
    if (token !== loadToken) return
    item.state = 'error'
    item.error = error.message
    current = null
    renderList()
    renderStageError(error)
    setStatus(t('status.inspectFailed', { error: error.message }))
  }
}

// ---------------------------------------------------------------------------
// rendering
// ---------------------------------------------------------------------------

function renderChrome() {
  const hasItems = state.items.length > 0
  dom.empty.hidden = hasItems
  dom.workspace.hidden = !hasItems
  dom.batchbar.hidden = !hasItems
  dom.count.textContent = String(state.items.length)
}

function revokePreview() {
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl)
    state.previewUrl = null
  }
}

function renderList() {
  dom.fileList.replaceChildren()
  state.items.forEach((item, index) => {
    const li = document.createElement('li')
    li.id = `opt-${index}`
    li.setAttribute('role', 'option')
    li.tabIndex = -1
    li.dataset.state = item.state
    li.setAttribute('aria-selected', index === state.active ? 'true' : 'false')

    const dot = document.createElement('span')
    dot.className = 'dot'
    dot.setAttribute('aria-hidden', 'true')

    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = item.name
    if (item.error) name.title = item.error

    const size = document.createElement('span')
    size.className = 'size'
    size.textContent = item.size != null ? formatSize(item.size) : ''

    li.append(dot, name, size)
    li.addEventListener('click', () => select(index))
    dom.fileList.append(li)
  })
  if (state.active >= 0 && state.active < state.items.length) {
    dom.fileList.setAttribute('aria-activedescendant', `opt-${state.active}`)
  } else {
    dom.fileList.removeAttribute('aria-activedescendant')
  }
}

function renderEmptyStage() {
  revokePreview()
  dom.previewWrap.replaceChildren()
  const placeholder = document.createElement('span')
  placeholder.className = 'placeholder'
  placeholder.textContent = t('panel.preview')
  dom.previewWrap.append(placeholder)
  dom.facts.replaceChildren()
  dom.warnings.hidden = true
  dom.changes.hidden = true
  dom.changesList.replaceChildren()
  dom.undo.disabled = true
  dom.dt.value = ''
  dom.offset.value = ''
  dom.gpsSummary.textContent = '—'
  dom.gpsMap.hidden = true
  dom.gpsMap.removeAttribute('href')
  dom.metaGroups.replaceChildren()
}

// Show the tags an edit changed this session, and enable Undo when available.
function renderChanges() {
  const item = state.items[state.active]
  dom.undo.disabled = !item?.canUndo
  const diff = current?.diff || []
  if (diff.length === 0 && !item?.canUndo) {
    dom.changes.hidden = true
    dom.changesList.replaceChildren()
    return
  }
  dom.changesList.replaceChildren(
    ...diff.map(({ key, from, to }) => {
      const li = document.createElement('li')
      const code = document.createElement('code')
      code.textContent = key
      const value = document.createElement('span')
      value.className = 'value'
      const unset = t('changes.none')
      value.textContent = `${from == null ? unset : from} → ${to == null ? unset : to}`
      li.append(code, value)
      return li
    }),
  )
  dom.changes.hidden = false
}

function renderStage() {
  const item = state.items[state.active]
  if (!current || !item) return renderEmptyStage()
  const { meta } = current
  const file = meta.file || {}

  // preview
  revokePreview()
  const mime = file.mime && file.mime.startsWith('image/') ? file.mime : 'image/*'
  state.previewUrl = URL.createObjectURL(new Blob([current.bytes], { type: mime }))
  dom.previewWrap.replaceChildren()
  const img = document.createElement('img')
  img.className = 'preview'
  img.alt = file.name || item.name
  img.src = state.previewUrl
  dom.previewWrap.append(img)

  // facts
  dom.facts.replaceChildren()
  const facts = []
  if (file.type) facts.push(['Type', file.type])
  if (file.width && file.height) facts.push(['Dimensions', `${file.width} × ${file.height}`])
  if (file.size != null) facts.push(['Size', formatSize(file.size)])
  if (file.mime) facts.push(['MIME', file.mime])
  for (const [label, value] of facts) {
    const dt = document.createElement('dt')
    dt.textContent = label
    const dd = document.createElement('dd')
    dd.textContent = value
    dom.facts.append(dt, dd)
  }

  // warnings
  if (Array.isArray(meta.warnings) && meta.warnings.length > 0) {
    dom.warningsList.replaceChildren(
      ...meta.warnings.map((warning) => {
        const li = document.createElement('li')
        li.textContent = warning
        return li
      }),
    )
    dom.warnings.hidden = false
  } else {
    dom.warnings.hidden = true
  }

  // capture time prefill — offset may live in its own tag
  const parts = toLocalParts(findDateTime(meta.tags)?.value)
  dom.dt.value = parts.local.replace('T', ' ')
  dom.offset.value = parts.offset || findOffset(meta.tags || {})

  renderChanges()

  // gps summary
  const gps = gpsKeys(meta.tags || {})
  dom.gpsSummary.textContent = gps.length ? t('gps.present', { count: gps.length }) : t('gps.none')
  const position = meta.position
  if (position) {
    dom.gpsMap.href = `https://www.openstreetmap.org/?mlat=${position.lat}&mlon=${position.lon}#map=15/${position.lat}/${position.lon}`
    dom.gpsMap.hidden = false
  } else {
    dom.gpsMap.hidden = true
    dom.gpsMap.removeAttribute('href')
  }
  dom.removeGps.disabled = gps.length === 0

  renderMeta(meta.tags || {})
}

function renderStageError(error) {
  renderEmptyStage()
  setStatus(t('status.inspectFailed', { error: error.message }))
}

function renderMeta(tags) {
  const query = dom.search.value.trim().toLowerCase()
  const groups = new Map()
  for (const [key, value] of Object.entries(tags)) {
    const cut = key.lastIndexOf(':')
    const group = cut > 0 ? key.slice(0, cut) : ''
    const tag = cut > 0 ? key.slice(cut + 1) : key
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push({ tag, value })
  }

  const names = [...groups.keys()].sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a)
    const ib = GROUP_ORDER.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b)
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })

  dom.metaGroups.replaceChildren()
  if (names.length === 0) {
    const note = document.createElement('div')
    note.className = 'meta-note'
    note.textContent = t('meta.empty')
    dom.metaGroups.append(note)
    return
  }

  let totalShown = 0
  let totalTags = 0
  for (const groupName of names) {
    const rows = groups.get(groupName).sort((a, b) => a.tag.localeCompare(b.tag))
    const details = document.createElement('details')
    details.className = 'group'
    details.open = true

    const summary = document.createElement('summary')
    const label = document.createElement('span')
    label.textContent = groupName || '—'
    const count = document.createElement('span')
    count.className = 'gcount'
    count.textContent = String(rows.length)
    summary.append(label, count)
    details.append(summary)

    const table = document.createElement('div')
    table.className = 'tag-table'
    let groupVisible = 0
    for (const row of rows) {
      totalTags++
      const tagEl = document.createElement('div')
      tagEl.className = 'tag'
      tagEl.textContent = row.tag
      const valEl = document.createElement('div')
      valEl.className = 'val'
      valEl.textContent = formatValue(row.value)

      const matches = !query || row.tag.toLowerCase().includes(query) || valEl.textContent.toLowerCase().includes(query)
      tagEl.classList.toggle('hidden', !matches)
      valEl.classList.toggle('hidden', !matches)
      if (matches) {
        groupVisible++
        totalShown++
      }

      const tagRow = document.createElement('div')
      tagRow.className = 'tag-row'
      tagRow.style.display = 'contents'
      tagRow.append(tagEl, valEl)
      table.append(tagRow)
    }
    details.append(table)
    details.hidden = query !== '' && groupVisible === 0
    dom.metaGroups.append(details)
  }

  const note = document.createElement('div')
  note.className = 'meta-note'
  note.id = 'meta-note'
  note.textContent =
    totalTags === 0 ? t('meta.empty') : t('meta.count', { shown: totalShown, total: totalTags })
  dom.metaGroups.append(note)
}

function formatValue(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

// Re-filter without rebuilding so typing stays cheap and focus is preserved.
function filterMeta() {
  const query = dom.search.value.trim().toLowerCase()
  let totalShown = 0
  let totalTags = 0
  for (const details of dom.metaGroups.querySelectorAll('details.group')) {
    let groupVisible = 0
    for (const row of details.querySelectorAll('.tag-row')) {
      totalTags++
      const tag = row.children[0]
      const val = row.children[1]
      const matches =
        !query || tag.textContent.toLowerCase().includes(query) || val.textContent.toLowerCase().includes(query)
      tag.classList.toggle('hidden', !matches)
      val.classList.toggle('hidden', !matches)
      if (matches) {
        groupVisible++
        totalShown++
      }
    }
    details.hidden = query !== '' && groupVisible === 0
  }
  const note = document.getElementById('meta-note')
  if (note) {
    note.textContent = totalTags === 0 ? t('meta.empty') : t('meta.count', { shown: totalShown, total: totalTags })
  }
}

// ---------------------------------------------------------------------------
// editing the active photo
// ---------------------------------------------------------------------------

// Record the prior bytes for undo, swap in the new metadata, and diff tags.
// The undo bytes come from the read that produced the edited file, not from
// whatever is selected now: a concurrent change or a selection switch must not
// make Undo write the wrong bytes.
function commitEdit(item, result) {
  const priorTags = current?.meta?.tags || {}
  const priorBytes = result.beforeBytes ?? current?.bytes ?? null
  item.undoBytes = priorBytes
  item.canUndo = priorBytes != null
  item.meta = result.meta
  item.size = result.size
  item.state = 'ready'
  item.diff = diffTags(priorTags, result.meta.tags)
  current = {
    bytes: result.bytes,
    version: result.version,
    meta: result.meta,
    diff: item.diff,
  }
}

async function undoEdit() {
  if (state.busy) return
  const item = state.items[state.active]
  if (!item || !item.canUndo || !current || !item.undoBytes) return
  const afterTags = current.meta?.tags || {}
  state.busy = true
  setBusyUi(true)
  setStatus(t('status.loading'))
  try {
    const result = await restoreBytes(item.source, item.undoBytes, current.version)
    current = {
      bytes: result.bytes,
      version: result.version,
      meta: result.meta,
      diff: diffTags(afterTags, result.meta.tags),
    }
    item.diff = current.diff
    item.meta = result.meta
    item.size = result.size
    item.state = 'ready'
    item.canUndo = false
    item.undoBytes = null
    renderStage()
    renderList()
    setStatus(t('status.restored'))
  } catch (error) {
    setStatus(t('status.editFailed', { error: describeError(error) }))
  } finally {
    state.busy = false
    setBusyUi(false)
  }
}

async function saveTime() {
  if (state.busy) return
  const item = state.items[state.active]
  if (!item) return
  const datetime = composeExif(dom.dt.value, dom.offset.value)
  if (!datetime) {
    setStatus(t('status.timeNotStored'))
    return
  }
  state.busy = true
  setBusyUi(true)
  setStatus(t('status.loading'))
  try {
    const result = await applyEdit(item.source, 'datetime', datetime)
    if (!result.ok) {
      setStatus(t('status.timeNotStored'))
      return
    }
    commitEdit(item, result)
    renderStage()
    renderList()
    setStatus(result.offsetStored ? t('status.savedTime') : t('status.offsetNotStored'))
  } catch (error) {
    setStatus(t('status.editFailed', { error: describeError(error) }))
  } finally {
    state.busy = false
    setBusyUi(false)
  }
}

async function removeGps() {
  if (state.busy) return
  const item = state.items[state.active]
  if (!item || !current) return
  const gps = gpsKeys(current.meta.tags || {})
  if (gps.length === 0) {
    setStatus(t('status.gpsNone'))
    return
  }
  const ok = await askConfirm({
    title: t('confirm.title'),
    body: t('confirm.body', { name: item.name }),
    confirmLabel: t('confirm.ok'),
  })
  if (!ok) return

  state.busy = true
  setBusyUi(true)
  setStatus(t('status.loading'))
  try {
    const result = await applyEdit(item.source, 'gps')
    if (!result.ok) {
      setStatus(t('status.gpsNotCleared'))
      return
    }
    commitEdit(item, result)
    renderStage()
    renderList()
    const removedCount = result.removed ? result.removed.length : gps.length
    setStatus(removedCount ? t('status.gpsRemoved', { count: removedCount }) : t('status.gpsNone'))
  } catch (error) {
    setStatus(t('status.editFailed', { error: describeError(error) }))
  } finally {
    state.busy = false
    setBusyUi(false)
  }
}

function describeError(error) {
  if (error && (error.code === 'ECONFLICT' || error.code === 'conflict')) return t('status.conflict')
  return (error && error.message) || String(error)
}

// ---------------------------------------------------------------------------
// batch processing
// ---------------------------------------------------------------------------

function syncBatchFields() {
  const setTime = dom.batchOp.value === 'set_capture_time'
  dom.batchDtField.hidden = !setTime
  dom.batchOffsetField.hidden = !setTime
}

async function runBatch() {
  if (state.busy || state.items.length === 0) return
  const op = dom.batchOp.value
  const apiOp = op === 'remove_gps' ? 'gps' : 'datetime'
  let datetime = null
  if (op === 'set_capture_time') {
    datetime = composeExif(dom.batchDt.value, dom.batchOffset.value)
    if (!datetime) {
      setStatus(t('status.timeNotStored'))
      return
    }
  }
  if (op === 'remove_gps') {
    const ok = await askConfirm({
      title: t('confirm.title'),
      body: t('confirm.batchBody', { count: state.items.length }),
      confirmLabel: t('confirm.ok'),
    })
    if (!ok) return
  }

  state.busy = true
  state.cancel = false
  setBusyUi(true)
  dom.batchCancel.hidden = false
  dom.batchResults.replaceChildren()
  dom.progress.max = state.items.length
  dom.progress.value = 0

  let succeeded = 0
  let failed = 0
  let done = 0

  for (let i = 0; i < state.items.length; i++) {
    if (state.cancel) break
    const item = state.items[i]
    item.state = 'processing'
    renderList()
    dom.progressText.textContent = t('status.batchRunning', { done: done, total: state.items.length })
    try {
      const priorTags = item.meta?.tags || {}
      const result = await applyEdit(item.source, apiOp, datetime)
      if (result.ok) {
        item.meta = result.meta
        item.size = result.size
        item.state = 'done'
        // Undo restores the active photo only, so keep prior bytes for that one
        // item instead of retaining every original in a large batch.
        if (state.items[state.active] === item) {
          item.undoBytes = result.beforeBytes
          item.canUndo = result.beforeBytes != null
        } else {
          item.undoBytes = null
          item.canUndo = false
        }
        item.diff = diffTags(priorTags, result.meta.tags)
        if (state.items[state.active] === item) {
          current = {
            bytes: result.bytes,
            version: result.version,
            meta: result.meta,
            diff: item.diff,
          }
        }
        const detail =
          op === 'remove_gps'
            ? t('status.gpsRemoved', { count: result.removed ? result.removed.length : 0 })
            : result.offsetStored
              ? t('status.savedTime')
              : t('status.offsetNotStored')
        appendResult(item.name, 'ok', detail)
        succeeded++
      } else {
        item.state = 'error'
        item.error = 'not verified'
        appendResult(item.name, 'fail', t('status.notVerified'))
        failed++
      }
    } catch (error) {
      item.state = 'error'
      item.error = describeError(error)
      appendResult(item.name, 'fail', describeError(error))
      failed++
    }
    done++
    dom.progress.value = done
    renderList()
  }

  dom.batchCancel.hidden = true
  state.busy = false
  setBusyUi(false)
  if (state.active >= 0 && state.items[state.active]) renderStage()
  const cancelled = state.cancel && done < state.items.length
  dom.progressText.textContent = cancelled
    ? t('status.batchCancelled', { done })
    : t('status.batchDone', { ok: succeeded, failed })
  setStatus(
    cancelled
      ? t('status.batchCancelled', { done })
      : t('status.batchDone', { ok: succeeded, failed }),
  )
  state.cancel = false
}

function appendResult(name, kind, detail) {
  const row = document.createElement('div')
  row.className = 'r'
  const left = document.createElement('span')
  left.textContent = name
  const right = document.createElement('span')
  right.className = `state ${kind}`
  right.textContent = kind === 'ok' ? t('batch.resultOk') : t('batch.resultFail')
  if (detail) right.title = detail
  row.append(left, right)
  dom.batchResults.append(row)
}

function setBusyUi(busy) {
  for (const el of [dom.saveTime, dom.removeGps, dom.batchRun, $('pick-folder'), $('clear')]) {
    if (el) el.disabled = busy
  }
  dom.fileList.setAttribute('aria-busy', busy ? 'true' : 'false')
}

// ---------------------------------------------------------------------------
// confirm dialog
// ---------------------------------------------------------------------------

function askConfirm({ title, body, confirmLabel }) {
  return new Promise((resolve) => {
    const dialog = $('confirm')
    dialog.querySelector('[data-role="title"]').textContent = title
    dialog.querySelector('[data-role="body"]').textContent = body
    const okBtn = dialog.querySelector('[data-role="ok"]')
    const cancelBtn = dialog.querySelector('[data-role="cancel"]')
    okBtn.textContent = confirmLabel
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      okBtn.removeEventListener('click', onOk)
      cancelBtn.removeEventListener('click', onCancel)
      dialog.removeEventListener('close', onClose)
      dialog.close()
      resolve(value)
    }
    const onOk = () => finish(true)
    const onCancel = () => finish(false)
    const onClose = () => finish(false)
    okBtn.addEventListener('click', onOk)
    cancelBtn.addEventListener('click', onCancel)
    dialog.addEventListener('close', onClose)
    dialog.showModal()
    okBtn.focus()
  })
}

// ---------------------------------------------------------------------------
// wiring
// ---------------------------------------------------------------------------

export function mount() {
  $('browse-pictures').addEventListener('click', addFromPlace)
  $('pick-folder').addEventListener('click', addFromFolder)
  $('clear').addEventListener('click', () => {
    if (state.busy) return
    clearAll()
  })
  dom.undo.addEventListener('click', undoEdit)
  dom.saveTime.addEventListener('click', saveTime)
  dom.removeGps.addEventListener('click', removeGps)
  dom.search.addEventListener('input', filterMeta)
  dom.batchOp.addEventListener('change', syncBatchFields)
  dom.batchRun.addEventListener('click', runBatch)
  dom.batchCancel.addEventListener('click', () => {
    state.cancel = true
    setStatus(t('status.cancelled'))
  })

  dom.fileList.addEventListener('keydown', (event) => {
    if (state.items.length === 0) return
    let next = state.active
    if (event.key === 'ArrowDown') next = Math.min(state.items.length - 1, state.active + 1)
    else if (event.key === 'ArrowUp') next = Math.max(0, state.active - 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = state.items.length - 1
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      select(state.active)
      return
    } else return
    event.preventDefault()
    select(next)
  })

  syncBatchFields()
  renderChrome()
  renderEmptyStage()
  checkEngine()
}
