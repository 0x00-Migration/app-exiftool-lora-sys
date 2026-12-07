import { spawn } from 'node:child_process'
import {
  accessSync,
  chmodSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  statSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from '../paths.js'

const HERE = dirname(fileURLToPath(import.meta.url))

// The backend runs from the project root in development, src/ while dev
// bundling, and .acde/backend inside a built package, so try each layout.
const CANDIDATES = [
  process.env.EXIFTOOL_RUNTIME_DIR,
  // Built package: .acde/backend -> .acde/web/runtime
  join(HERE, '..', 'web', 'runtime'),
  join(HERE, 'web', 'runtime'),
  join(HERE, '..', '..', 'web', 'runtime'),
  // Development: src/backend/engine -> public/runtime
  join(HERE, '..', '..', '..', 'public', 'runtime'),
  join(HERE, '..', '..', 'public', 'runtime'),
  join(process.cwd(), 'public', 'runtime'),
].filter(Boolean)

function isExecutable(file) {
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function layoutOf(dir) {
  const perl = join(dir, 'perl', 'bin', 'perl')
  const exiftool = join(dir, 'exiftool', 'exiftool')
  const lib = join(dir, 'exiftool', 'lib', 'Image', 'ExifTool.pm')
  return existsSync(perl) && existsSync(exiftool) && existsSync(lib)
    ? { perl, exiftool }
    : null
}

// A read-only package cannot be chmodded; run the runtime from a writable copy.
function ensureRunnable(dir, layout) {
  if (isExecutable(layout.perl) && isExecutable(layout.exiftool)) return dir
  try {
    chmodSync(layout.perl, 0o755)
    chmodSync(layout.exiftool, 0o755)
    return dir
  } catch {
    const copy = join(dataDir(), 'runtime')
    mkdirSync(copy, { recursive: true })
    cpSync(dir, copy, { recursive: true, force: true })
    const copied = layoutOf(copy)
    chmodSync(copied.perl, 0o755)
    chmodSync(copied.exiftool, 0o755)
    return copy
  }
}

let ready

export function binaries() {
  ready ??= prepare()
  return ready
}

function prepare() {
  let dir
  let layout
  for (const candidate of CANDIDATES) {
    layout = layoutOf(candidate)
    if (layout) {
      dir = candidate
      break
    }
  }
  if (!dir) {
    throw new Error(
      'Bundled Perl + ExifTool not found. Run scripts/fetch-binaries.sh before building.',
    )
  }
  const finalDir = ensureRunnable(dir, layout)
  const paths = {
    dir: finalDir,
    perl: join(finalDir, 'perl', 'bin', 'perl'),
    exiftool: join(finalDir, 'exiftool', 'exiftool'),
  }
  statSync(paths.perl)
  statSync(paths.exiftool)
  return paths
}

export function run(file, args, { timeout = 60_000, env } = {}) {
  return new Promise((resolve) => {
    const child = spawn(file, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: env ? { ...process.env, ...env } : process.env,
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeout)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        code: timedOut ? -1 : (code ?? -1),
        stdout,
        stderr: timedOut ? `${stderr}\ntimed out after ${timeout} ms` : stderr,
      })
    })
  })
}
