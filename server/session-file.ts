import { spawn } from 'node:child_process'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const file = join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'CloudMusicSimple', 'community-session.dat')

function protect(input: string, operation: 'Protect' | 'Unprotect'): Promise<string> {
  if (process.platform !== 'win32') return Promise.reject(new Error('Windows credential storage is unavailable'))
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $inputText = [Console]::In.ReadToEnd(); $bytes = [Convert]::FromBase64String($inputText); $result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($result))`
  return new Promise((resolve, reject) => {
    const child = spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    let output = ''
    const timer = setTimeout(() => child.kill(), 8000)
    child.stdout.setEncoding('ascii')
    child.stdout.on('data', chunk => { output += chunk })
    child.stdin.on('error', () => { /* The process exit handles an unavailable credential store. */ })
    child.once('error', reject)
    child.once('close', code => {
      clearTimeout(timer)
      if (code === 0 && output) resolve(output)
      else reject(new Error('Windows credential storage failed'))
    })
    child.stdin.end(input)
  })
}

export const communitySessionFile = {
  async load() {
    try { return Buffer.from(await protect(await readFile(file, 'ascii'), 'Unprotect'), 'base64').toString('utf8') }
    catch { return '' }
  },
  async save(cookie: string) {
    const encrypted = await protect(Buffer.from(cookie, 'utf8').toString('base64'), 'Protect')
    await mkdir(dirname(file), { recursive: true })
    const temporary = file + '.' + process.pid + '.tmp'
    try {
      await writeFile(temporary, encrypted, { mode: 0o600 })
      await rename(temporary, file)
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined)
    }
  },
  clear() { return rm(file, { force: true }) },
}
