import { existsSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isAllowedImageFilename, resolveLocalImage } from './imageResolver.js'

const imageReferencePattern = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi

const extractImageReferences = value => {
  if (typeof value !== 'string') return []
  const references = []
  let match
  while ((match = imageReferencePattern.exec(value)) !== null) {
    if (isAllowedImageFilename(match[1])) references.push(match[1])
  }
  return references
}

const ideaImageReferences = idea => {
  if (typeof idea === 'string') return extractImageReferences(idea)
  if (Array.isArray(idea)) return idea.flatMap(extractImageReferences)
  return []
}

class BreakContent {
  constructor (rootPath) {
    this.snapshotsPath = join(rootPath, 'break-snapshots')
    if (!existsSync(this.snapshotsPath)) {
      mkdirSync(this.snapshotsPath, { recursive: true })
    }
    this.activeContextIds = new Set()
    this.contexts = new Map()
    this.lastContextId = null
  }

  createContext (idea, imagePaths) {
    if (this.lastContextId && this.contexts.has(this.lastContextId) &&
        !this.activeContextIds.has(this.lastContextId)) {
      const previous = this.contexts.get(this.lastContextId)
      this.contexts.delete(this.lastContextId)
      rmSync(previous.snapshotDir, { recursive: true, force: true })
    }
    const contextId = `break-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const snapshotDir = join(this.snapshotsPath, contextId)
    mkdirSync(snapshotDir, { recursive: true })
    const snapshotPaths = []
    for (const filename of [...new Set(ideaImageReferences(idea))]) {
      for (const imagesPath of imagePaths) {
        const source = resolveLocalImage(imagesPath, filename)
        if (!source) continue
        try {
          cpSync(new URL(source), join(snapshotDir, filename))
          snapshotPaths.push(snapshotDir)
          break
        } catch {
          // keep searching the remaining image folders
        }
      }
    }
    this.contexts.set(contextId, {
      imagePaths: [...new Set([...snapshotPaths, ...imagePaths])],
      snapshotDir
    })
    this.activeContextIds.add(contextId)
    this.lastContextId = contextId
    return contextId
  }

  reuseLastContext () {
    if (!this.lastContextId || !this.contexts.has(this.lastContextId)) return null
    this.activeContextIds.add(this.lastContextId)
    return this.lastContextId
  }

  resolveImage (contextId, filename) {
    const context = this.contexts.get(contextId)
    if (!context) return null
    for (const imagesPath of context.imagePaths) {
      const resolved = resolveLocalImage(imagesPath, filename)
      if (resolved) return resolved
    }
    return null
  }

  releaseContext (contextId) {
    this.activeContextIds.delete(contextId)
    const context = this.contexts.get(contextId)
    if (!context) return
    if (this.lastContextId === contextId) return
    this.contexts.delete(contextId)
    rmSync(context.snapshotDir, { recursive: true, force: true })
  }

  hasActiveBreak () {
    return this.activeContextIds.size > 0
  }

  pruneSnapshots () {
    if (!existsSync(this.snapshotsPath)) return
    const liveDirs = new Set([...this.contexts.values()].map(context => context.snapshotDir))
    for (const entry of readdirSync(this.snapshotsPath)) {
      const snapshotDir = join(this.snapshotsPath, entry)
      if (!liveDirs.has(snapshotDir)) {
        rmSync(snapshotDir, { recursive: true, force: true })
      }
    }
  }
}

export { extractImageReferences, ideaImageReferences, BreakContent as default }
