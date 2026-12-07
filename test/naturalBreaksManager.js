import 'chai/register-should'
import { join } from 'path'
import NaturalBreaksManager from '../app/utils/naturalBreaksManager'
import Store from 'electron-store'
import defaultSettings from '../app/utils/defaultSettings'
import { rm } from 'node:fs/promises'

describe('naturalBreaksManager', function () {
  let settings = null
  let naturalBreaksManager = null

  beforeEach(() => {
    settings = new Store({
      cwd: join(__dirname),
      name: 'test-settings-naturalBreaksManager',
      defaults: defaultSettings
    })
    naturalBreaksManager = new NaturalBreaksManager(settings)
  })

  it('should be running with default settings', () => {
    naturalBreaksManager.isOnNaturalBreak.should.be.equal(false)
    naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
    naturalBreaksManager.usingNaturalBreaks.should.be.equal(true)
  })

  it('should not be running with naturalBreaks: false', () => {
    settings.set('naturalBreaks', false)
    naturalBreaksManager.stop()
    naturalBreaksManager = null
    naturalBreaksManager = new NaturalBreaksManager(settings)
    naturalBreaksManager.isOnNaturalBreak.should.be.equal(false)
    naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
    naturalBreaksManager.usingNaturalBreaks.should.be.equal(false)
  })

  it('should be running with naturalBreaks: true', () => {
    settings.set('naturalBreaks', true)
    naturalBreaksManager.stop()
    naturalBreaksManager = null
    naturalBreaksManager = new NaturalBreaksManager(settings)
    naturalBreaksManager.isOnNaturalBreak.should.be.equal(false)
    naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
    naturalBreaksManager.usingNaturalBreaks.should.be.equal(true)
  })

  it('should start when start()', () => {
    naturalBreaksManager.stop()
    naturalBreaksManager.start()
    naturalBreaksManager.isOnNaturalBreak.should.be.equal(false)
    naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
    naturalBreaksManager.usingNaturalBreaks.should.be.equal(true)
  })

  it('should stop when stop()', () => {
    naturalBreaksManager.stop()
    naturalBreaksManager.usingNaturalBreaks.should.be.equal(false)
    naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
    naturalBreaksManager.isOnNaturalBreak.should.be.equal(false)
    naturalBreaksManager.idleTime.should.be.equal(0)
  })

  it('does not create a second timer when start() is called twice', () => {
    naturalBreaksManager.stop()
    naturalBreaksManager.start()
    const timer = naturalBreaksManager.timer
    naturalBreaksManager.start()
    naturalBreaksManager.timer.should.be.equal(timer)
  })

  it('emits clearBreakScheduler only once while idle stays above the reset time', () => new Promise((resolve) => {
    naturalBreaksManager.stop()
    naturalBreaksManager.naturalBreaksCheckInterval = 20
    let mockedIdleTime = 0
    Object.defineProperty(naturalBreaksManager, 'idleTime', { get: () => mockedIdleTime, configurable: true })
    const resetTime = naturalBreaksManager.settings.get('naturalBreaksInactivityResetTime')
    mockedIdleTime = resetTime + 50000
    let clearCount = 0
    naturalBreaksManager.on('clearBreakScheduler', () => { clearCount += 1 })
    naturalBreaksManager.start()
    setTimeout(() => {
      clearCount.should.be.equal(1)
      naturalBreaksManager.isSchedulerCleared.should.be.equal(true)
      naturalBreaksManager.stop()
      resolve()
    }, 150)
  }))

  it('emits naturalBreakFinished once after activity returns', () => new Promise((resolve) => {
    naturalBreaksManager.stop()
    naturalBreaksManager.naturalBreaksCheckInterval = 20
    let mockedIdleTime = 0
    Object.defineProperty(naturalBreaksManager, 'idleTime', { get: () => mockedIdleTime, configurable: true })
    const resetTime = naturalBreaksManager.settings.get('naturalBreaksInactivityResetTime')
    mockedIdleTime = resetTime + 50000
    let finishedCount = 0
    naturalBreaksManager.on('naturalBreakFinished', () => { finishedCount += 1 })
    naturalBreaksManager.start()
    setTimeout(() => {
      mockedIdleTime = 0
      setTimeout(() => {
        naturalBreaksManager.stop()
        finishedCount.should.be.equal(1)
        naturalBreaksManager.isSchedulerCleared.should.be.equal(false)
        resolve()
      }, 100)
    }, 80)
  }))

  it('does not emit events from ticks after stop()', () => new Promise((resolve) => {
    naturalBreaksManager.stop()
    naturalBreaksManager.naturalBreaksCheckInterval = 20
    let mockedIdleTime = 0
    Object.defineProperty(naturalBreaksManager, 'idleTime', { get: () => mockedIdleTime, configurable: true })
    mockedIdleTime = naturalBreaksManager.settings.get('naturalBreaksInactivityResetTime') + 50000
    let clearCount = 0
    naturalBreaksManager.on('clearBreakScheduler', () => { clearCount += 1 })
    naturalBreaksManager.start()
    naturalBreaksManager.stop()
    setTimeout(() => {
      clearCount.should.be.equal(0)
      resolve()
    }, 120)
  }))

  afterEach(async () => {
    naturalBreaksManager.stop()
    naturalBreaksManager = null

    if (settings) {
      await rm(join(__dirname, '/test-settings-naturalBreaksManager.json'), { force: true })
      settings = null
    }
  })
})
