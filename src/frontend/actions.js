import { applyEdit, inspectSource, listFolder, readSource, sourceName } from './operations.js'

// Actions name files the way a regular app can reach them: a granted root id
// (a shared place such as "pictures", or "folder-…" for a picked folder) plus a
// path inside that root. Absolute host paths are not visible to this app.
const DEFAULT_ROOT = 'pictures'

function error(code, message) {
  return { error: { code, message } }
}

// Every action schema is additionalProperties:false; refuse unknown keys rather
// than silently ignoring them.
function rejectUnknown(args, allowed) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) return error('bad_args', `Unknown argument "${key}".`)
  }
  return null
}

function parseRoot(value) {
  if (value === undefined) return DEFAULT_ROOT
  if (typeof value !== 'string' || value.length === 0) return null
  if (value.includes('/') || value.includes('\\')) return null
  return value
}

// A root-relative path must stay inside the root: no absolute paths, no "..".
function parseRelativePath(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  if (value.startsWith('/') || value.includes('\\')) return null
  if (value.split('/').some((part) => part === '' || part === '.' || part === '..')) return null
  return value
}

function parseTarget(args) {
  const root = parseRoot(args.root)
  const path = parseRelativePath(args.path)
  if (!root || !path) return null
  return { kind: 'root', root, path }
}

function inspectPhotoAction(args) {
  if (!args || typeof args !== 'object') return error('bad_args', 'Arguments must be an object.')
  const unknown = rejectUnknown(args, ['root', 'path'])
  if (unknown) return unknown
  const target = parseTarget(args)
  if (!target) return error('bad_args', 'path must be relative to the root; root must be a root id.')

  return (async () => {
    try {
      const data = await readSource(target)
      const meta = await inspectSource(target, data)
      return { ok: true, output: { file: meta.file, tags: meta.tags, warnings: meta.warnings } }
    } catch (failure) {
      return error('failed', failure.message)
    }
  })()
}

function setCaptureTimeAction(args) {
  if (!args || typeof args !== 'object') return error('bad_args', 'Arguments must be an object.')
  const unknown = rejectUnknown(args, ['root', 'path', 'datetime'])
  if (unknown) return unknown
  const target = parseTarget(args)
  if (!target) return error('bad_args', 'path must be relative to the root; root must be a root id.')
  if (typeof args.datetime !== 'string' || args.datetime.length === 0) {
    return error('bad_args', 'datetime is required.')
  }

  return (async () => {
    try {
      const result = await applyEdit(target, 'datetime', args.datetime)
      if (!result.ok) return error('not_verified', 'The new capture time did not save as expected.')
      return {
        ok: true,
        output: {
          before: result.before,
          after: result.after,
          verified: result.verified,
          offsetStored: result.offsetStored,
        },
      }
    } catch (failure) {
      return error('failed', failure.message)
    }
  })()
}

function removeGpsAction(args) {
  if (!args || typeof args !== 'object') return error('bad_args', 'Arguments must be an object.')
  const unknown = rejectUnknown(args, ['root', 'path'])
  if (unknown) return unknown
  const target = parseTarget(args)
  if (!target) return error('bad_args', 'path must be relative to the root; root must be a root id.')

  return (async () => {
    try {
      const result = await applyEdit(target, 'gps')
      if (!result.ok) return error('not_verified', 'GPS tags remained after saving.')
      return { ok: true, output: { removed: result.removed, verified: result.verified } }
    } catch (failure) {
      return error('failed', failure.message)
    }
  })()
}

function report(call, done, text) {
  try {
    call?.progress?.(done, text)
  } catch {
    // The caller may have stopped listening; the job still runs.
  }
}

// Targets come from one folder inside the root, or from an explicit path list.
// Returns null when the caller supplied neither.
async function collectBatchTargets(args, root) {
  if (args.directory !== undefined) {
    const directory = args.directory === '' ? '' : parseRelativePath(args.directory)
    if (directory === null) return { bad: 'directory must be relative to the root.' }
    const found = await listFolder(root, directory)
    return { targets: found.map((entry) => entry.source) }
  }
  if (args.paths !== undefined) {
    if (!Array.isArray(args.paths) || args.paths.length === 0) {
      return { bad: 'paths must be a non-empty array.' }
    }
    const targets = []
    for (const value of args.paths) {
      const path = parseRelativePath(value)
      if (!path) return { bad: 'every path must be relative to the root.' }
      targets.push({ kind: 'root', root, path })
    }
    return { targets }
  }
  return null
}

function batchProcessAction(args, call) {
  if (!args || typeof args !== 'object') return error('bad_args', 'Arguments must be an object.')
  const unknown = rejectUnknown(args, ['root', 'operation', 'directory', 'paths', 'datetime'])
  if (unknown) return unknown
  if (args.operation !== 'set_capture_time' && args.operation !== 'remove_gps') {
    return error('bad_args', 'operation must be set_capture_time or remove_gps.')
  }
  if (args.operation === 'set_capture_time' && (typeof args.datetime !== 'string' || !args.datetime)) {
    return error('bad_args', 'datetime is required for set_capture_time.')
  }
  const root = parseRoot(args.root)
  if (!root) return error('bad_args', 'root must be a root id.')
  const apiOp = args.operation === 'remove_gps' ? 'gps' : 'datetime'

  return (async () => {
    let collected
    try {
      collected = await collectBatchTargets(args, root)
    } catch (failure) {
      return error('failed', failure.message)
    }
    if (!collected) return error('bad_args', 'Provide a directory or a paths list.')
    if (collected.bad) return error('bad_args', collected.bad)
    const targets = collected.targets
    if (targets.length === 0) return { ok: true, output: { total: 0, succeeded: 0, failed: 0, results: [] } }

    const results = []
    let succeeded = 0
    let failed = 0
    for (let i = 0; i < targets.length; i++) {
      if (call?.signal?.aborted) {
        report(call, i / targets.length, `Stopped after ${i} of ${targets.length}`)
        return error('cancelled', 'The batch was cancelled.')
      }
      const target = targets[i]
      const name = sourceName(target)
      try {
        const result = await applyEdit(target, apiOp, args.datetime)
        if (result.ok) {
          succeeded++
          results.push({ root, path: target.path, name, ok: true })
        } else {
          failed++
          results.push({ root, path: target.path, name, ok: false, error: 'not verified' })
        }
      } catch (failure) {
        failed++
        results.push({ root, path: target.path, name, ok: false, error: failure.message })
      }
      report(call, (i + 1) / targets.length, `${i + 1} / ${targets.length}`)
    }

    return { ok: true, output: { total: targets.length, succeeded, failed, results } }
  })()
}

export async function registerActions() {
  let actions
  try {
    // A computed specifier keeps a runtime without acde:actions (0.1.3) from
    // failing the whole page at import time; there the import rejects and the
    // UI keeps working. Runtimes with actions (1.2.3 and later) register them.
    const specifier = ['acde', 'actions'].join(':')
    ;({ actions } = await import(/* @vite-ignore */ specifier))
  } catch {
    return false
  }
  if (!actions || typeof actions.handle !== 'function') return false
  actions.handle('inspect_photo', inspectPhotoAction)
  actions.handle('set_capture_time', setCaptureTimeAction)
  actions.handle('remove_gps', removeGpsAction)
  actions.handle('batch_process', batchProcessAction)
  return true
}
