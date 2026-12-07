import { afterEach, describe, expect, it, vi } from 'vitest'
import BreaksPlanner from '../app/breaksPlanner.js'

vi.mock('electron', () => ({
  app: {},
  powerMonitor: {},
  nativeTheme: {},
  screen: {}
}))

const settingsValues = {
  naturalBreaks: false,
  naturalBreaksCheckInterval: 2000,
  naturalBreaksInactivityResetTime: 300000,
  monitorDnd: false,
  monitorDndCheckInterval: 2000,
  appExclusions: [],
  appExclusionsCheckInterval: 2000,
  miniBreak: true,
  longBreak: true,
  miniBreakInterval: 600000,
  longBreakInterval: 2,
  longBreakNotification: true,
  longBreakNotificationInterval: 30000,
  miniBreakNotification: true,
  miniBreakNotificationInterval: 10000
}
const settings = {
  get: (key) => settingsValues[key]
}

describe('BreaksPlanner pause scheduling', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stores the deadline and emits the resume event once', () => {
    vi.useFakeTimers()
    const planner = new BreaksPlanner(settings)
    let resumeEvents = 0
    planner.on('resumeBreaks', () => { resumeEvents += 1 })
    const deadlineEpoch = Date.now() + 1000

    planner.pause(1000, {
      pauseId: 'pause-morning',
      deadlineEpoch,
      pausePolicy: { strategy: 'sunrise' }
    })

    expect(planner.isPaused).toBe(true)
    expect(planner.pauseId).toBe('pause-morning')
    expect(planner.pauseDeadlineEpoch).toBe(deadlineEpoch)
    expect(planner.pausePolicy.strategy).toBe('sunrise')
    expect(planner.scheduler.reference).toBe('resumeBreaks')

    vi.advanceTimersByTime(1001)
    expect(resumeEvents).toBe(1)

    planner.resume()
    expect(planner.isPaused).toBe(false)
    expect(planner.pauseId).toBeNull()
    expect(planner.pauseDeadlineEpoch).toBeNull()
    expect(planner.scheduler.reference).toBe('startMiniBreakNotification')
    planner.scheduler.cancel()
  })

  it('replaces an old pause timer without firing the old deadline', () => {
    vi.useFakeTimers()
    const planner = new BreaksPlanner(settings)
    let resumeEvents = 0
    planner.on('resumeBreaks', () => { resumeEvents += 1 })

    planner.pause(10000)
    const firstScheduler = planner.scheduler
    planner.pause(20)

    expect(planner.scheduler).not.toBe(firstScheduler)
    vi.advanceTimersByTime(10001)
    expect(resumeEvents).toBe(1)
    planner.scheduler.cancel()
  })

  it('cancels a pause timer when resume is requested', () => {
    vi.useFakeTimers()
    const planner = new BreaksPlanner(settings)
    let resumeEvents = 0
    planner.on('resumeBreaks', () => { resumeEvents += 1 })

    planner.pause(1000)
    planner.resume()
    vi.advanceTimersByTime(2000)

    expect(resumeEvents).toBe(0)
    expect(planner.isPaused).toBe(false)
    planner.scheduler.cancel()
  })
})
