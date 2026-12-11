import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Vitest runs from the repository root
const root = process.cwd()

describe('Dockerfile pnpm version', () => {
  it('matches the packageManager field in package.json', () => {
    const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8')
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(root, 'package.json'), 'utf8')
    ) as { packageManager: string }

    const dockerVersion = /ghcr\.io\/pnpm\/pnpm:([\d.]+)-alpine/.exec(
      dockerfile
    )?.[1]
    const packageVersion = /^pnpm@([\d.]+)/.exec(
      packageJson.packageManager
    )?.[1]

    expect(packageVersion).toBeDefined()
    expect(dockerVersion).toBe(packageVersion)
  })
})
