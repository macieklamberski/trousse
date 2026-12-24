import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as entry from './index.js'

const sourceDirectory = join(import.meta.dirname, '..')
const typesDirectory = join(sourceDirectory, 'types')
const utilsDirectory = join(sourceDirectory, 'utils')

const isSourceFile = (file: string): boolean => {
  return file.endsWith('.ts') && !file.endsWith('.test.ts')
}

const topicFiles = readdirSync(sourceDirectory).filter(isSourceFile)
const typeFiles = readdirSync(typesDirectory).filter(isSourceFile)
const exportedTypeRegex = /^export type (\w+)/gm
const nonWordRegex = /\W+/

const utilFiles = readdirSync(utilsDirectory).filter(isSourceFile)

describe('index', () => {
  it.each(topicFiles)('should export every runtime name of %s', async (file) => {
    const module = await import(join(sourceDirectory, file))
    const value = Object.keys(module)
    const missing = value.filter((name) => !(name in entry))

    expect(missing).toHaveLength(0)
  })

  // A package that returns such a type without writing it down cannot build its declarations.
  it.each(typeFiles)('should export every type of types/%s', (file) => {
    const entrySource = readFileSync(join(import.meta.dirname, 'index.ts'), 'utf8')
    const value = readFileSync(join(typesDirectory, file), 'utf8')
    const names = Array.from(value.matchAll(exportedTypeRegex), ([, name]) => name)
    const entryNames = entrySource.split(nonWordRegex)
    const missing = names.filter((name) => !entryNames.includes(name))

    expect(names).not.toHaveLength(0)
    expect(missing).toHaveLength(0)
  })

  it.each(utilFiles)('should export no name of utils/%s', async (file) => {
    const module = await import(join(utilsDirectory, file))
    const value = Object.keys(module)
    const leaked = value.filter((name) => name in entry)

    expect(leaked).toHaveLength(0)
  })
})
