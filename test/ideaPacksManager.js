import 'chai/register-should'
import { afterEach, beforeEach, describe, it } from 'vitest'
import { join } from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync, cpSync, renameSync } from 'node:fs'
import IdeaPacksManager, { slugify } from '../app/utils/ideaPacksManager.js'

const pngSignature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
const rootPath = join(__dirname, 'test-idea-packs-root')
const sourcePath = join(rootPath, 'source-pack')

const writeManifest = (path, manifest) =>
  writeFileSync(join(path, 'idea-pack.json'), JSON.stringify(manifest))

const writeImage = (path, name, buffer = pngSignature) =>
  writeFileSync(join(path, name), buffer)

const validManifest = () => ({
  name: 'Desk Stretches',
  version: '1.0.0',
  ideas: [
    { data: 'Roll your shoulders.', enabled: true },
    { type: 'long', data: ['Desk yoga', 'Try this pose <img src="pose.png">'], images: ['pose.png'] }
  ]
})

describe('ideaPacksManager', function () {
  beforeEach(() => {
    mkdirSync(join(sourcePath, 'images'), { recursive: true })
    writeManifest(sourcePath, validManifest())
    writeImage(join(sourcePath, 'images'), 'pose.png')
  })

  afterEach(() => {
    rmSync(rootPath, { recursive: true, force: true })
  })

  it('slugifies pack names into safe directory ids', () => {
    slugify('My Great Pack!').should.equal('my-great-pack')
    slugify('../escape').should.equal('escape')
  })

  it('previews a valid pack without changing stored packs', () => {
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.preview(sourcePath)
    result.ok.should.equal(true)
    result.pack.id.should.equal('desk-stretches')
    result.pack.ideas.should.have.length(2)
    manager.list().should.have.length(0)
  })

  it('rejects a pack with a broken image resource', () => {
    writeImage(join(sourcePath, 'images'), 'pose.png', Buffer.from('not an image'))
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.preview(sourcePath)
    result.ok.should.equal(false)
    result.errors.some(error => error.includes('pose.png')).should.equal(true)
  })

  it('validates images embedded in long break text arrays', () => {
    const manifest = validManifest()
    manifest.ideas[1].data = ['Title', 'Broken <img src="gone.png"> here']
    delete manifest.ideas[1].images
    writeManifest(sourcePath, manifest)
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.preview(sourcePath)
    result.ok.should.equal(false)
    result.errors.some(error => error.includes('gone.png')).should.equal(true)
  })

  it('rejects a directory that has a compliant image name', () => {
    rmSync(join(sourcePath, 'images', 'pose.png'))
    mkdirSync(join(sourcePath, 'images', 'pose.png'))
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.preview(sourcePath)
    result.ok.should.equal(false)
  })

  it('rejects a pack without a manifest', () => {
    rmSync(join(sourcePath, 'idea-pack.json'))
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.preview(sourcePath)
    result.ok.should.equal(false)
    result.errors[0].should.include('manifest')
  })

  it('imports a valid pack and keeps it disabled until explicitly enabled', () => {
    const manager = new IdeaPacksManager(rootPath)
    const result = manager.importPack(sourcePath)
    result.ok.should.equal(true)
    manager.list().map(pack => pack.id).should.deep.equal(['desk-stretches'])
    manager.loadIdeas([]).should.have.length(0)
    const ideas = manager.loadIdeas(['desk-stretches'])
    ideas.should.have.length(2)
    ideas[1].packId.should.equal('desk-stretches')
    ideas[1].type.should.equal('long')
  })

  it('restores the previous pack when re-importing a broken replacement', () => {
    const manager = new IdeaPacksManager(rootPath)
    manager.importPack(sourcePath).ok.should.equal(true)

    const brokenPath = join(rootPath, 'broken-pack')
    mkdirSync(join(brokenPath, 'images'), { recursive: true })
    const brokenManifest = validManifest()
    brokenManifest.ideas[1].images = ['missing.png']
    writeManifest(brokenPath, brokenManifest)

    const result = manager.importPack(brokenPath)
    result.ok.should.equal(false)
    const stored = manager.list()
    stored.should.have.length(1)
    existsSync(manager.imagesPathFor('desk-stretches')).should.equal(true)
  })

  it('allows fixing resources and re-importing under the same id', () => {
    const manager = new IdeaPacksManager(rootPath)
    manager.importPack(sourcePath).ok.should.equal(true)

    writeImage(join(sourcePath, 'images'), 'pose.png', Buffer.from('broken'))
    manager.preview(sourcePath).ok.should.equal(false)
    writeImage(join(sourcePath, 'images'), 'pose.png')
    const reimported = manager.importPack(sourcePath)
    reimported.ok.should.equal(true)
    manager.list().should.have.length(1)
  })

  it('skips disabled ideas but keeps enabled ones in order', () => {
    const manager = new IdeaPacksManager(rootPath)
    const manifest = validManifest()
    manifest.ideas[0].enabled = false
    writeManifest(sourcePath, manifest)
    manager.importPack(sourcePath)
    const ideas = manager.loadIdeas(['desk-stretches'])
    ideas.should.have.length(1)
    ideas[0].data[0].should.equal('Desk yoga')
  })

  it('removes a pack and reports missing packs', () => {
    const manager = new IdeaPacksManager(rootPath)
    manager.importPack(sourcePath)
    manager.removePack('desk-stretches').should.equal(true)
    manager.list().should.have.length(0)
    manager.removePack('desk-stretches').should.equal(false)
  })

  it('refuses path traversal in pack ids', () => {
    const manager = new IdeaPacksManager(rootPath)
    manager.removePack('../../etc').should.equal(false)
  })

  it('rejects images nested in subdirectories', () => {
    mkdirSync(join(sourcePath, 'images', 'nested'))
    writeImage(join(sourcePath, 'images', 'nested'), 'pose.png')
    const manager = new IdeaPacksManager(rootPath)
    manager.preview(sourcePath).ok.should.equal(false)
  })

  it('copies the whole folder, including resources, on import', () => {
    const manager = new IdeaPacksManager(rootPath)
    manager.importPack(sourcePath)
    const copiedImage = join(manager.imagesPathFor('desk-stretches'), 'pose.png')
    existsSync(copiedImage).should.equal(true)
    cpSync(sourcePath, join(rootPath, 'moved-source'), { recursive: true })
    renameSync(sourcePath, join(rootPath, 'gone'))
    existsSync(copiedImage).should.equal(true)
  })
})
