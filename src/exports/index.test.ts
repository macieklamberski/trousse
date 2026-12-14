import { describe, expect, it } from 'bun:test'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as entry from './index.js'
import * as testingEntry from './testing.js'

const sourceDirectory = join(import.meta.dirname, '..')
const utilsDirectory = join(sourceDirectory, 'utils')

const isSourceFile = (file: string): boolean => {
  return file.endsWith('.ts') && !file.endsWith('.test.ts')
}

const topicFiles = readdirSync(sourceDirectory).filter((file) => {
  return isSourceFile(file) && file !== 'types.ts'
})
const utilFiles = readdirSync(utilsDirectory).filter(isSourceFile)

describe('index', () => {
  it.each(topicFiles)('should export every runtime name of %s', async (file) => {
    const module = await import(join(sourceDirectory, file))
    const value = Object.keys(module)
    const missing = value.filter((name) => !(name in entry))

    expect(missing).toHaveLength(0)
  })

  it.each(utilFiles)('should export no name of utils/%s', async (file) => {
    const module = await import(join(utilsDirectory, file))
    const value = Object.keys(module)
    const leaked = value.filter((name) => name in entry)

    expect(leaked).toHaveLength(0)
  })

  it('should export no name of the testing entry', () => {
    const value = Object.keys(testingEntry)
    const leaked = value.filter((name) => name in entry)

    expect(leaked).toHaveLength(0)
  })
})
