import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { join } from 'path'
import { rm } from 'node:fs/promises'
import BreaksPlanner from '../app/breaksPlanner.js'
import Store from 'electron-store'
import defaultSettings from '../app/utils/defaultSettings.js'

describe('breaksPlanner blocking reasons', () => {
  let settings = null
  let planner = null

  beforeEach(() => {
    vi.useFakeTimers()
    settings = new Store({
      cwd: join(import.meta.dirname, '..'),
      name: 'test-settings-breaksPlanner',
      defaults: defaultSettings
    })
    settings.set('naturalBreaks', false)
    settings.set('monitorDnd', false)
    settings.set('appExclusions', [])
    planner = new BreaksPlanner(settings)
    planner.nextBreak()
  })

  afterEach(() => {
    planner.naturalBreaksManager.stop()
    planner.dndManager.stop()
    planner.appExclusionsManager.stop()
    vi.useRealTimers()
    if (settings) {
      const settingsFile = join(import.meta.dirname, '..', 'test-settings-breaksPlanner.json')
      settings = null
      return rm(settingsFile, { force: true })
    }
  })

  it('starts with no blocking reason and an active scheduler', () => {
    expect(planner.isBlocked).toBe(false)
    expect([...planner.blockingReasons]).toEqual([])
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('clears the scheduler when a blocking reason starts', () => {
    planner.dndManager.emit('dndStarted')
    expect(planner.blockingReasons.has('dnd')).toBe(true)
    expect(planner.isBlocked).toBe(true)
    expect(planner.scheduler.reference).toBeNull()
  })

  it('does not resume while another blocking reason remains', () => {
    planner.dndManager.emit('dndStarted')
    planner.naturalBreaksManager.emit('clearBreakScheduler')
    expect([...planner.blockingReasons].sort()).toEqual(['dnd', 'idle'])

    planner.dndManager.emit('dndFinished')
    expect(planner.blockingReasons.has('idle')).toBe(true)
    expect(planner.scheduler.reference).toBeNull()
  })

  it('replans only after every blocking reason is removed', () => {
    planner.dndManager.emit('dndStarted')
    planner.naturalBreaksManager.emit('clearBreakScheduler')
    planner.dndManager.emit('dndFinished')
    expect(planner.scheduler.reference).toBeNull()

    planner.naturalBreaksManager.emit('naturalBreakFinished')
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('ignores duplicate starts of the same blocking reason', () => {
    planner.dndManager.emit('dndStarted')
    planner.dndManager.emit('dndStarted')
    expect([...planner.blockingReasons]).toEqual(['dnd'])
  })

  it('ignores the end of a reason that was never active', () => {
    planner.dndManager.emit('dndFinished')
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('does not let blocking reasons interrupt a running break', () => {
    planner.emit('miniBreakStarted', false)
    expect(planner.scheduler.reference).toBe('finishMiniBreak')

    planner.dndManager.emit('dndStarted')
    planner.naturalBreaksManager.emit('clearBreakScheduler')
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).toBe('finishMiniBreak')
  })

  it('closes a running break only once for a pause app exclusion', () => {
    planner.emit('miniBreakStarted', false)
    let finishCount = 0
    planner.on('finishMiniBreak', () => { finishCount += 1 })

    planner.appExclusionsManager.emit('appExclusionStarted', 'pause', 'blocking-app')
    planner.appExclusionsManager.emit('appExclusionStarted', 'pause', 'blocking-app')
    expect(finishCount).toBe(1)
    expect([...planner.blockingReasons]).toEqual(['appExclusion'])
  })

  it('keeps blocking state when the pause app exclusion starts during a break', () => {
    planner.emit('miniBreakStarted', false)
    planner.appExclusionsManager.emit('appExclusionStarted', 'pause', 'blocking-app')
    expect(planner.blockingReasons.has('appExclusion')).toBe(true)
  })

  it('handles resume-rule app exclusions as a reason that clears when the app runs', () => {
    planner.appExclusionsManager.emit('appExclusionFinished', 'resume')
    expect(planner.blockingReasons.has('appExclusion')).toBe(true)
    expect(planner.scheduler.reference).toBeNull()

    planner.appExclusionsManager.emit('appExclusionStarted', 'resume', 'resume-app')
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('manual pause persists the indefinite pause intent', () => {
    planner.pause(1)
    expect(planner.isPaused).toBe(true)
    expect(settings.get('pausedIndefinitely')).toBe(true)

    planner.resume()
    expect(planner.isPaused).toBe(false)
    expect(settings.get('pausedIndefinitely')).toBe(false)
  })

  it('timed pause does not mark the pause as indefinite', () => {
    planner.pause(300000)
    expect(planner.isPaused).toBe(true)
    expect(settings.get('pausedIndefinitely')).toBe(false)
    planner.resume()
  })

  it('a new planner restores an indefinite pause saved in settings', () => {
    settings.set('pausedIndefinitely', true)
    const restored = new BreaksPlanner(settings)
    restored.pause(1)
    expect(restored.isPaused).toBe(true)
    expect(restored.scheduler).toBeNull()
    restored.resume()
  })

  it('reset does nothing while manually paused', () => {
    planner.pause(1)
    planner.reset()
    expect(planner.isPaused).toBe(true)
    planner.resume()
  })

  it('reset clears blocking reasons and replans', () => {
    planner.dndManager.emit('dndStarted')
    planner.naturalBreaksManager.emit('clearBreakScheduler')
    planner.reset()
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('turning DND monitoring off clears the dnd reason and replans', () => {
    planner.dndManager.isOnDnd = true
    planner.dndManager.emit('dndStarted')
    expect(planner.scheduler.reference).toBeNull()

    planner.doNotDisturb(false)
    expect(planner.blockingReasons.has('dnd')).toBe(false)
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('turning natural breaks monitoring off clears the idle reason and replans', () => {
    planner.naturalBreaksManager.isSchedulerCleared = true
    planner.naturalBreaksManager.emit('clearBreakScheduler')
    expect(planner.scheduler.reference).toBeNull()

    planner.naturalBreaks(false)
    expect(planner.blockingReasons.has('idle')).toBe(false)
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })

  it('does not replan on manual resume while an external blocker is still active', () => {
    planner.dndManager.isOnDnd = true
    planner.dndManager.emit('dndStarted')
    expect(planner.scheduler.reference).toBeNull()

    planner.pause(1)
    expect(planner.isPaused).toBe(true)

    planner.resume()
    expect(planner.isPaused).toBe(false)
    expect(planner.blockingReasons.has('dnd')).toBe(true)
    expect(planner.isBlocked).toBe(true)
    expect(planner.scheduler.reference).toBeNull()

    planner.dndManager.isOnDnd = false
    planner.dndManager.emit('dndFinished')
    expect(planner.isBlocked).toBe(false)
    expect(planner.scheduler.reference).not.toBeNull()
  })
})
