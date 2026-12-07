import applyBreakHealthEffect, { dangerColorForTheme, removeBreakHealthEffect } from '../app/utils/breakHealthEffect'
import 'chai/register-should'

function fakeDocument () {
  const classes = new Set()
  const properties = new Map()
  return {
    body: {
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name)
      },
      style: {
        setProperty: (name, value) => properties.set(name, value),
        removeProperty: (name) => properties.delete(name)
      }
    },
    classes,
    properties
  }
}

describe('dangerColorForTheme', function () {
  it('returns specific color for Green Clouds theme', function () {
    dangerColorForTheme('#478484').should.deep.equal([255, 36, 36, 1.5])
  })

  it('returns pink-red for Autumn Be Blessed theme', function () {
    dangerColorForTheme('#633738').should.deep.equal([255, 50, 80, 1.5])
  })

  it('returns darker red for Snow White theme', function () {
    dangerColorForTheme('#ffffff').should.deep.equal([200, 30, 30, 2.0])
  })

  it('returns lighter red for Graphite Crystal theme', function () {
    dangerColorForTheme('#1D1F21').should.deep.equal([255, 70, 70, 1.0])
  })

  it('returns boosted red for Coffee Kisses theme', function () {
    dangerColorForTheme('#A49898').should.deep.equal([255, 36, 36, 1.5])
  })

  it('returns boosted red for Morning Swim theme', function () {
    dangerColorForTheme('#567890').should.deep.equal([255, 36, 36, 1.4])
  })

  it('returns default red for unknown custom color', function () {
    dangerColorForTheme('#123456').should.deep.equal([255, 36, 36, 1.0])
  })

  it('is case-insensitive', function () {
    dangerColorForTheme('#FFFFFF').should.deep.equal([200, 30, 30, 2.0])
    dangerColorForTheme('#1d1f21').should.deep.equal([255, 70, 70, 1.0])
    dangerColorForTheme('#A49898').should.deep.equal([255, 36, 36, 1.5])
  })

  it('returns default red when themeColor is null or undefined', function () {
    dangerColorForTheme(null).should.deep.equal([255, 36, 36, 1.0])
    dangerColorForTheme(undefined).should.deep.equal([255, 36, 36, 1.0])
  })
})

describe('applyBreakHealthEffect', function () {
  let doc

  beforeEach(function () {
    doc = fakeDocument()
    globalThis.document = doc
  })

  afterEach(function () {
    delete globalThis.document
  })

  it('adds overlay class and shadow when danger is high enough', function () {
    applyBreakHealthEffect(5, true, '#478484')
    doc.classes.has('break-health-mode').should.equal(true)
    doc.properties.has('--break-health-shadow').should.equal(true)
  })

  it('does not add overlay when health mode is off', function () {
    applyBreakHealthEffect(5, false, '#478484')
    doc.classes.has('break-health-mode').should.equal(false)
    doc.properties.has('--break-health-shadow').should.equal(false)
  })

  it('does not add overlay when danger is too low', function () {
    applyBreakHealthEffect(2, true, '#478484')
    doc.classes.has('break-health-mode').should.equal(false)
    doc.properties.has('--break-health-shadow').should.equal(false)
  })

  it('clears the old overlay when health mode gets disabled', function () {
    applyBreakHealthEffect(5, true, '#478484')
    applyBreakHealthEffect(5, false, '#478484')
    doc.classes.has('break-health-mode').should.equal(false)
    doc.properties.has('--break-health-shadow').should.equal(false)
  })

  it('clears the old overlay when danger recovers', function () {
    applyBreakHealthEffect(5, true, '#478484')
    applyBreakHealthEffect(1, true, '#478484')
    doc.classes.has('break-health-mode').should.equal(false)
    doc.properties.has('--break-health-shadow').should.equal(false)
  })

  it('removeBreakHealthEffect clears class and shadow', function () {
    applyBreakHealthEffect(5, true, '#478484')
    removeBreakHealthEffect()
    doc.classes.has('break-health-mode').should.equal(false)
    doc.properties.has('--break-health-shadow').should.equal(false)
  })
})
