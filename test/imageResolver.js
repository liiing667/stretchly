import { isAllowedImageFilename, isRealImage, resolveLocalImage, resolveImageFromPaths } from '../app/utils/imageResolver'
import { beforeEach, afterEach } from 'vitest'
import { should as chaiShould } from 'chai'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const should = chaiShould()

describe('imageResolver', function () {
  const testDir = join(__dirname, 'test-images')
  const pngBytes = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])

  beforeEach(() => {
    if (!existsSync(testDir)) {
      mkdirSync(testDir, { recursive: true })
    }
  })

  afterEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true })
    }
  })

  describe('isAllowedImageFilename', () => {
    it('allows valid PNG filenames', () => {
      isAllowedImageFilename('image.png').should.equal(true)
      isAllowedImageFilename('my-image.png').should.equal(true)
      isAllowedImageFilename('my_image.png').should.equal(true)
      isAllowedImageFilename('image123.png').should.equal(true)
    })

    it('allows valid JPEG filenames', () => {
      isAllowedImageFilename('photo.jpg').should.equal(true)
      isAllowedImageFilename('photo.jpeg').should.equal(true)
      isAllowedImageFilename('PHOTO.JPG').should.equal(true)
    })

    it('allows valid WebP filenames', () => {
      isAllowedImageFilename('image.webp').should.equal(true)
      isAllowedImageFilename('IMAGE.WEBP').should.equal(true)
    })

    it('allows valid GIF filenames', () => {
      isAllowedImageFilename('animation.gif').should.equal(true)
      isAllowedImageFilename('ANIMATION.GIF').should.equal(true)
    })

    it('rejects invalid extensions', () => {
      isAllowedImageFilename('image.svg').should.equal(false)
      isAllowedImageFilename('image.bmp').should.equal(false)
      isAllowedImageFilename('image.txt').should.equal(false)
      isAllowedImageFilename('script.js').should.equal(false)
    })

    it('rejects filenames with paths', () => {
      isAllowedImageFilename('../image.png').should.equal(false)
      isAllowedImageFilename('./image.png').should.equal(false)
      isAllowedImageFilename('/image.png').should.equal(false)
      isAllowedImageFilename('folder/image.png').should.equal(false)
    })

    it('rejects filenames with special characters', () => {
      isAllowedImageFilename('image$.png').should.equal(false)
      isAllowedImageFilename('image@.png').should.equal(false)
      isAllowedImageFilename('image!.png').should.equal(false)
      isAllowedImageFilename('image .png').should.equal(false)
    })

    it('rejects filenames without extension', () => {
      isAllowedImageFilename('image').should.equal(false)
      isAllowedImageFilename('').should.equal(false)
    })

    it('rejects URLs', () => {
      isAllowedImageFilename('http://example.com/image.png').should.equal(false)
      isAllowedImageFilename('https://example.com/image.png').should.equal(false)
      isAllowedImageFilename('file:///image.png').should.equal(false)
    })
  })

  describe('resolveLocalImage', () => {
    it('returns file URL for existing image', () => {
      const filename = 'test-image.png'
      const filepath = join(testDir, filename)
      writeFileSync(filepath, pngBytes)

      const result = resolveLocalImage(testDir, filename)
      fileURLToPath(result).should.equal(filepath)
    })

    for (const directory of ['images#1', 'images%20backup', 'images with spaces', 'obrázky']) {
      it(`returns a usable file URL for images in "${directory}"`, () => {
        const imagesPath = join(testDir, directory)
        const filename = 'test-image.png'
        const filepath = join(imagesPath, filename)
        mkdirSync(imagesPath)
        writeFileSync(filepath, pngBytes)

        const result = resolveLocalImage(imagesPath, filename)
        const url = new URL(result)

        url.protocol.should.equal('file:')
        url.hash.should.equal('')
        url.search.should.equal('')
        fileURLToPath(url).should.equal(filepath)
        readFileSync(url).equals(pngBytes).should.equal(true)
      })
    }

    it('returns null for non-existent image', () => {
      const result = resolveLocalImage(testDir, 'nonexistent.png')
      should.not.exist(result)
    })

    it('returns null when a directory has a compliant image name', () => {
      const directoryPath = join(testDir, 'folder.png')
      mkdirSync(directoryPath)
      const result = resolveLocalImage(testDir, 'folder.png')
      should.not.exist(result)
    })

    it('returns null for files without a real image signature', () => {
      const filepath = join(testDir, 'fake.png')
      writeFileSync(filepath, 'this is definitely not an image')
      isRealImage(filepath, 'fake.png').should.equal(false)
      should.not.exist(resolveLocalImage(testDir, 'fake.png'))
    })

    it('accepts files with matching image signatures', () => {
      const signatures = {
        'png.png': Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A]),
        'jpg.jpg': Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]),
        'gif.gif': Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39])
      }
      for (const [filename, buffer] of Object.entries(signatures)) {
        const filepath = join(testDir, filename)
        writeFileSync(filepath, buffer)
        isRealImage(filepath, filename).should.equal(true)
      }
    })

    it('accepts webp files with RIFF/WEBP signatures', () => {
      const filename = 'image.webp'
      const filepath = join(testDir, filename)
      const buffer = Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.alloc(4),
        Buffer.from('WEBP'),
        Buffer.alloc(8)
      ])
      writeFileSync(filepath, buffer)
      isRealImage(filepath, filename).should.equal(true)
    })

    it('searches multiple image folders in order', () => {
      const firstPath = join(testDir, 'first')
      const secondPath = join(testDir, 'second')
      mkdirSync(firstPath)
      mkdirSync(secondPath)
      const filepath = join(secondPath, 'only-here.png')
      writeFileSync(filepath, Buffer.from([0x89, 0x50, 0x4E, 0x47]))
      const result = resolveImageFromPaths([firstPath, secondPath], 'only-here.png')
      should.exist(result)
      fileURLToPath(result).should.equal(filepath)
      should.not.exist(resolveImageFromPaths([firstPath], 'only-here.png'))
    })

    it('returns null for invalid filename', () => {
      const result = resolveLocalImage(testDir, '../image.png')
      should.not.exist(result)
    })

    it('returns null for invalid extension', () => {
      const filename = 'test.svg'
      const filepath = join(testDir, filename)
      writeFileSync(filepath, 'test')

      const result = resolveLocalImage(testDir, filename)
      should.not.exist(result)
    })

    it('handles different valid image formats', () => {
      const formats = new Map([
        ['test.png', Buffer.from([0x89, 0x50, 0x4E, 0x47])],
        ['test.jpg', Buffer.from([0xFF, 0xD8, 0xFF])],
        ['test.jpeg', Buffer.from([0xFF, 0xD8, 0xFF])],
        ['test.webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])],
        ['test.gif', Buffer.from([0x47, 0x49, 0x46, 0x38])]
      ])

      formats.forEach((buffer, filename) => {
        const filepath = join(testDir, filename)
        writeFileSync(filepath, buffer)

        const result = resolveLocalImage(testDir, filename)
        fileURLToPath(result).should.equal(filepath)

        unlinkSync(filepath)
      })
    })

    it('returns null for path traversal attempts', () => {
      const result = resolveLocalImage(testDir, '../../../etc/passwd.png')
      should.not.exist(result)
    })

    it('returns null for Windows-style path traversal attempts', () => {
      const result = resolveLocalImage(testDir, '..\\..\\..\\secret.png')
      should.not.exist(result)
    })

    it('is case insensitive for extensions', () => {
      const filename = 'test-image.PNG'
      const filepath = join(testDir, filename)
      writeFileSync(filepath, pngBytes)

      const result = resolveLocalImage(testDir, filename)
      fileURLToPath(result).should.equal(filepath)
    })
  })
})
