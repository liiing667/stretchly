import { join } from 'path'
import { existsSync, statSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const imageFilenameRegex = /^[A-Za-z0-9._-]+\.(png|jpe?g|webp|gif)$/i

const isAllowedImageFilename = name => imageFilenameRegex.test(name)

const imageSignatures = [
  { ext: 'png', bytes: [0x89, 0x50, 0x4E, 0x47] },
  { ext: 'jpg', bytes: [0xFF, 0xD8, 0xFF] },
  { ext: 'gif', bytes: [0x47, 0x49, 0x46, 0x38] }
]

const hasWebpSignature = buffer =>
  buffer.length >= 12 &&
  buffer.toString('ascii', 0, 4) === 'RIFF' &&
  buffer.toString('ascii', 8, 12) === 'WEBP'

const isRealImage = (filepath, filename) => {
  let stats
  try {
    stats = statSync(filepath)
  } catch {
    return false
  }
  if (!stats.isFile() || stats.size === 0) return false
  let buffer
  try {
    buffer = readFileSync(filepath).subarray(0, 12)
  } catch {
    return false
  }
  if (hasWebpSignature(buffer)) return true
  const ext = filename.split('.').pop().toLowerCase()
  const signature = imageSignatures.find(item => item.ext === (ext === 'jpeg' ? 'jpg' : ext))
  if (!signature) return false
  return signature.bytes.every((byte, index) => buffer[index] === byte)
}

const resolveLocalImage = (imagesPath, filename) => {
  if (!isAllowedImageFilename(filename)) return null
  const p = join(imagesPath, filename)
  if (existsSync(p) && isRealImage(p, filename)) return pathToFileURL(p).href
  return null
}

const resolveImageFromPaths = (imagesPaths, filename) => {
  if (!isAllowedImageFilename(filename)) return null
  for (const imagesPath of imagesPaths) {
    const resolved = resolveLocalImage(imagesPath, filename)
    if (resolved) return resolved
  }
  return null
}

export { isAllowedImageFilename, isRealImage, resolveLocalImage, resolveImageFromPaths }
