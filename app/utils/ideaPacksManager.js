import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, renameSync, cpSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { isAllowedImageFilename, isRealImage } from './imageResolver.js'
import { ideaImageReferences } from './breakContent.js'

const manifestFilenames = ['idea-pack.json', 'package.json']
const validBreakTypes = ['mini', 'long']

const slugify = value =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)

const isPlainObject = value =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const validateIdea = (idea, index, imagesDir, errors) => {
  if (!isPlainObject(idea)) {
    errors.push(`idea #${index + 1} must be an object`)
    return
  }
  if (typeof idea.enabled !== 'undefined' && typeof idea.enabled !== 'boolean') {
    errors.push(`idea #${index + 1} has a non-boolean "enabled" value`)
  }
  const type = idea.type || 'mini'
  if (!validBreakTypes.includes(type)) {
    errors.push(`idea #${index + 1} has an unknown type "${idea.type}"`)
  }
  const { data } = idea
  if (typeof data === 'string') {
    if (data.length === 0) errors.push(`idea #${index + 1} has empty data`)
  } else if (Array.isArray(data) && data.length === 2 &&
      data.every(item => typeof item === 'string')) {
    if (data.some(item => item.length === 0)) errors.push(`idea #${index + 1} has empty data`)
  } else {
    errors.push(`idea #${index + 1} data must be a string or a pair of strings`)
    return
  }
  const images = [...new Set([...(idea.images || []), ...ideaImageReferences(idea.data)])]
  for (const image of images) {
    if (typeof image !== 'string' || !isAllowedImageFilename(image)) {
      errors.push(`idea #${index + 1} references an invalid image name "${image}"`)
      continue
    }
    const imagePath = join(imagesDir, image)
    if (!existsSync(imagePath) || !isRealImage(imagePath, image)) {
      errors.push(`idea #${index + 1} references missing or broken image "${image}"`)
    }
  }
}

const findManifestPath = sourcePath => {
  for (const filename of manifestFilenames) {
    const candidate = join(sourcePath, filename)
    if (existsSync(candidate) && lstatSync(candidate).isFile()) return candidate
  }
  return null
}

const validatePackSource = sourcePath => {
  const errors = []
  const manifestPath = findManifestPath(sourcePath)
  if (!manifestPath) {
    return { errors: ['pack is missing an idea-pack.json manifest'], manifest: null }
  }
  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    return { errors: ['manifest is not valid JSON'], manifest: null }
  }
  if (!isPlainObject(manifest)) {
    return { errors: ['manifest must contain a JSON object'], manifest: null }
  }
  if (typeof manifest.name !== 'string' || manifest.name.trim().length === 0) {
    errors.push('manifest requires a non-empty "name"')
  }
  if (typeof manifest.version !== 'string' || manifest.version.trim().length === 0) {
    errors.push('manifest requires a non-empty "version"')
  }
  if (!Array.isArray(manifest.ideas) || manifest.ideas.length === 0) {
    errors.push('manifest requires a non-empty "ideas" array')
    return { errors, manifest }
  }
  const imagesDir = join(sourcePath, 'images')
  manifest.ideas.forEach((idea, index) => validateIdea(idea, index, imagesDir, errors))
  if (existsSync(imagesDir)) {
    for (const entry of readdirSync(imagesDir)) {
      const entryPath = join(imagesDir, entry)
      if (lstatSync(entryPath).isDirectory()) {
        errors.push(`images folder must not contain subdirectories ("${entry}")`)
      }
    }
  }
  return { errors, manifest }
}

class IdeaPacksManager {
  constructor (rootPath) {
    this.packsPath = join(rootPath, 'idea-packs')
    if (!existsSync(this.packsPath)) {
      mkdirSync(this.packsPath, { recursive: true })
    }
  }

  packDir (id) {
    return join(this.packsPath, id)
  }

  readManifest (id) {
    const manifestPath = findManifestPath(this.packDir(id))
    if (!manifestPath) return null
    try {
      return JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch {
      return null
    }
  }

  list () {
    if (!existsSync(this.packsPath)) return []
    return readdirSync(this.packsPath)
      .filter(id => findManifestPath(this.packDir(id)) !== null)
      .map(id => {
        const manifest = this.readManifest(id)
        return {
          id,
          name: manifest?.name || id,
          version: manifest?.version || '',
          ideas: manifest?.ideas || []
        }
      })
  }

  preview (sourcePath) {
    const { errors, manifest } = validatePackSource(sourcePath)
    if (errors.length > 0) return { ok: false, errors, pack: null }
    const id = slugify(manifest.id || manifest.name)
    return {
      ok: true,
      errors: [],
      pack: {
        id,
        name: manifest.name,
        version: manifest.version,
        ideas: manifest.ideas.map(idea => ({
          type: idea.type || 'mini',
          data: idea.data,
          images: idea.images || [],
          enabled: idea.enabled !== false
        }))
      }
    }
  }

  importPack (sourcePath) {
    const preview = this.preview(sourcePath)
    if (!preview.ok) return preview
    const { id } = preview.pack
    if (!id) return { ok: false, errors: ['manifest name produces an invalid pack id'], pack: null }
    const destination = this.packDir(id)
    const backup = existsSync(destination) ? `${destination}.backup` : null
    if (backup) renameSync(destination, backup)
    try {
      cpSync(sourcePath, destination, { recursive: true, errorOnExist: false, force: true })
      const recheck = validatePackSource(destination)
      if (recheck.errors.length > 0) {
        throw new Error(recheck.errors.join('; '))
      }
    } catch (error) {
      rmSync(destination, { recursive: true, force: true })
      if (backup) renameSync(backup, destination)
      return { ok: false, errors: [error.message], pack: null }
    }
    if (backup) rmSync(backup, { recursive: true, force: true })
    return preview
  }

  removePack (id) {
    const destination = this.packDir(id)
    const relative = join(this.packsPath, id)
    if (relative !== destination || !existsSync(destination)) return false
    rmSync(destination, { recursive: true, force: true })
    return true
  }

  imagesPathFor (id) {
    return join(this.packDir(id), 'images')
  }

  loadIdeas (enabledIds = []) {
    const enabled = new Set(enabledIds)
    const ideas = []
    for (const pack of this.list()) {
      if (!enabled.has(pack.id)) continue
      for (const idea of pack.ideas) {
        if (idea.enabled === false) continue
        ideas.push({
          data: idea.data,
          images: idea.images || [],
          packId: pack.id,
          type: idea.type || 'mini'
        })
      }
    }
    return ideas
  }
}

export { slugify, validatePackSource, IdeaPacksManager as default }
