import 'chai/register-should'
import { afterEach, beforeEach, describe, it } from 'vitest'
import { join } from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import BreakContent, { extractImageReferences } from '../app/utils/breakContent.js'

const pngSignature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
const rootPath = join(__dirname, 'test-break-content-root')

describe('breakContent', function () {
  beforeEach(() => {
    mkdirSync(rootPath, { recursive: true })
  })

  afterEach(() => {
    rmSync(rootPath, { recursive: true, force: true })
  })

  it('extracts only allowed image filenames from html', () => {
    const html = '<img src="a.png"><img src="https://example.com/b.png"><img src="../c.png">'
    extractImageReferences(html).should.deep.equal(['a.png'])
  })

  it('snapshots referenced resources when a break starts', () => {
    const imagesPath = join(rootPath, 'pack', 'images')
    mkdirSync(imagesPath, { recursive: true })
    writeFileSync(join(imagesPath, 'pose.png'), pngSignature)
    const content = new BreakContent(rootPath)

    const contextId = content.createContext('Look <img src="pose.png">', [imagesPath])
    const resolved = content.resolveImage(contextId, 'pose.png')
    should.exist(resolved)
    fileURLToPath(resolved).should.include('break-snapshots')
  })

  it('replays the last break with its snapshot after the pack is removed', () => {
    const imagesPath = join(rootPath, 'pack', 'images')
    mkdirSync(imagesPath, { recursive: true })
    writeFileSync(join(imagesPath, 'pose.png'), pngSignature)
    const content = new BreakContent(rootPath)

    const contextId = content.createContext('Look <img src="pose.png">', [imagesPath])
    content.releaseContext(contextId)
    rmSync(join(rootPath, 'pack'), { recursive: true, force: true })

    const replayId = content.reuseLastContext()
    replayId.should.equal(contextId)
    const resolved = content.resolveImage(replayId, 'pose.png')
    should.exist(resolved)
    existsSync(fileURLToPath(resolved)).should.equal(true)
  })

  it('keeps the displayed break working while its context is active', () => {
    const imagesPath = join(rootPath, 'pack', 'images')
    mkdirSync(imagesPath, { recursive: true })
    writeFileSync(join(imagesPath, 'pose.png'), pngSignature)
    const content = new BreakContent(rootPath)

    const contextId = content.createContext('Look <img src="pose.png">', [imagesPath])
    content.hasActiveBreak().should.equal(true)
    rmSync(join(rootPath, 'pack'), { recursive: true, force: true })
    should.exist(content.resolveImage(contextId, 'pose.png'))
  })

  it('prunes snapshots that no longer belong to a context', () => {
    const imagesPath = join(rootPath, 'pack', 'images')
    mkdirSync(imagesPath, { recursive: true })
    writeFileSync(join(imagesPath, 'pose.png'), pngSignature)
    const content = new BreakContent(rootPath)

    const firstContext = content.createContext('first <img src="pose.png">', [imagesPath])
    content.releaseContext(firstContext)
    content.contexts.has(firstContext).should.equal(true)
    const secondContext = content.createContext('second <img src="pose.png">', [imagesPath])
    content.contexts.has(firstContext).should.equal(false)
    content.pruneSnapshots()

    should.not.exist(content.resolveImage(firstContext, 'pose.png'))
    should.exist(content.resolveImage(secondContext, 'pose.png'))
  })

  it('returns null for images unknown to the context', () => {
    const content = new BreakContent(rootPath)
    const contextId = content.createContext('no images', [])
    should.not.exist(content.resolveImage(contextId, 'missing.png'))
  })
})
