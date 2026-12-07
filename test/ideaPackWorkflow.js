import 'chai/register-should'
import { afterEach, beforeEach, describe, it } from 'vitest'
import { join } from 'node:path'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import IdeaPacksManager from '../app/utils/ideaPacksManager.js'
import BreakContent from '../app/utils/breakContent.js'
import IdeasLoader from '../app/utils/ideasLoader.js'
import { resolveImageFromPaths } from '../app/utils/imageResolver.js'

const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
const rootPath = join(__dirname, 'test-workflow-root')

const manifest = ideas => JSON.stringify({
  name: 'Workflow Pack',
  version: '1.0.0',
  ideas
})

describe('idea pack end-to-end workflow', function () {
  beforeEach(() => mkdirSync(rootPath, { recursive: true }))

  afterEach(() => rmSync(rootPath, { recursive: true, force: true }))

  it('imports a broken pack, fixes it, and keeps replay working across replacements', () => {
    const userData = join(rootPath, 'user-data')
    const source = join(rootPath, 'downloads', 'workflow-pack')
    mkdirSync(join(source, 'images'), { recursive: true })
    writeFileSync(join(source, 'idea-pack.json'), manifest([
      { data: 'one <img src="a.png">' },
      { data: 'two <img src="b.png">' },
      { data: 'three <img src="c.png">' }
    ]))
    writeFileSync(join(source, 'images', 'a.png'), png)
    writeFileSync(join(source, 'images', 'b.png'), Buffer.from('broken bytes'))
    writeFileSync(join(source, 'images', 'c.png'), png)

    const manager = new IdeaPacksManager(userData)
    const content = new BreakContent(userData)

    // 1. Import attempt with a broken resource is rejected and changes nothing.
    const failed = manager.importPack(source)
    failed.ok.should.equal(false)
    failed.errors.some(error => error.includes('b.png')).should.equal(true)
    manager.list().should.have.length(0)

    // 2. Fix the resource locally, then the preview passes and import succeeds.
    writeFileSync(join(source, 'images', 'b.png'), png)
    manager.preview(source).ok.should.equal(true)
    manager.importPack(source).ok.should.equal(true)
    manager.list().should.have.length(1)

    // 3. Disabled packs never contribute ideas until enabled.
    manager.loadIdeas([]).should.have.length(0)
    const enabledIds = ['workflow-pack']
    const loaded = manager.loadIdeas(enabledIds)
    loaded.should.have.length(3)

    // 4. Selection honors enabled state and avoids consecutive repeats across rounds.
    const loader = new IdeasLoader(loaded.map(item => ({ ...item, enabled: true })))
    const shuffled = loader.ideas()
    const sequence = Array.from({ length: 10 }, () => shuffled.randomElement)
    for (let i = 1; i < sequence.length; i++) {
      sequence[i].should.not.equal(sequence[i - 1])
    }

    // 5. A break snapshots the resources it displays.
    const searchPaths = () => [
      manager.imagesPathFor('workflow-pack'),
      join(userData, 'images')
    ]
    const idea = loaded[0]
    const contextId = content.createContext(idea.data, searchPaths())
    const shown = content.resolveImage(contextId, 'a.png')
    should.exist(shown)

    // 6. Replacing the pack with a repaired version keeps the displayed break intact.
    writeFileSync(join(source, 'images', 'a.png'), Buffer.from('temporarily broken'))
    const stillVisible = content.resolveImage(contextId, 'a.png')
    should.exist(stillVisible)
    writeFileSync(join(source, 'images', 'a.png'), png)

    // 7. Removing the pack does not break the last break replay snapshot.
    content.releaseContext(contextId)
    manager.removePack('workflow-pack').should.equal(true)
    existsSync(manager.imagesPathFor('workflow-pack')).should.equal(false)
    should.not.exist(resolveImageFromPaths(searchPaths(), 'a.png'))
    const replayId = content.reuseLastContext()
    should.exist(replayId)
    const replayed = content.resolveImage(replayId, 'a.png')
    should.exist(replayed)
    existsSync(fileURLToPath(replayed)).should.equal(true)

    // 8. Re-importing the fixed pack restores live resources.
    manager.importPack(source).ok.should.equal(true)
    should.exist(resolveImageFromPaths(searchPaths(), 'a.png'))
  })
})
