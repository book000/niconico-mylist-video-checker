import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, vi } from 'vitest'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

/**
 * Creates a temporary directory that is removed after the current test.
 * @returns The absolute path of the directory
 */
export function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nmvc-test-'))
  tempDirs.push(dir)
  return dir
}

/**
 * Writes `config` as `config.json` in `dir` and points `CONFIG_PATH` at it.
 * The environment is restored after the current test (`unstubEnvs`).
 * @param dir Directory to write into
 * @param config JSON value written as the config file
 */
export function stubConfigPath(dir: string, config: unknown): void {
  const file = path.join(dir, 'config.json')
  fs.writeFileSync(file, JSON.stringify(config))
  vi.stubEnv('CONFIG_PATH', file)
}
