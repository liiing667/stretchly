import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import MeeusSunMoon from 'meeussunmoon'
import { UntilMorning } from '../app/utils/untilMorning.js'
import {
  PauseStateStore,
  createMorningPauseRecord,
  isPauseDue
} from '../app/utils/pauseState.js'

const settingsFrom = (values) => ({
  get: (key) => values[key]
})

describe('UntilMorning deadline resolution', () => {
  it('keeps a later sunrise in the same hour instead of waiting until next day', () => {
    const cases = [
      { latitude: 40, longitude: 14, expectedMs: 2074000 },
      { latitude: 50, longitude: 14, expectedMs: 3254000 }
    ]

    for (const testCase of cases) {
      const day = DateTime.fromISO('2026-06-15T00:00:00', { zone: 'UTC' })
      const rise = MeeusSunMoon.sunrise(day, testCase.latitude, testCase.longitude)
      const beforeRiseHour = rise.startOf('hour')
      const settings = settingsFrom({
        morningHour: 'sunrise',
        posLatitude: testCase.latitude,
        posLongitude: testCase.longitude
      })
      const untilMorning = new UntilMorning(settings)
      const deadline = untilMorning.resolve(beforeRiseHour)

      expect(Math.round(deadline.durationMs)).toBe(testCase.expectedMs)
      expect(deadline.deadlineEpoch).toBe(rise.toMillis())
      expect(deadline.kind).toBe('sunrise')
      expect(deadline.deadline.toMillis()).toBeGreaterThan(beforeRiseHour.toMillis())
      expect(untilMorning.msToSunrise(beforeRiseHour)).toBe(deadline.durationMs)
    }
  })

  it('selects the configured wall hour before that hour arrives', () => {
    const now = DateTime.fromISO('2026-05-25T05:00:00', { zone: 'Europe/Amsterdam' })
    const deadline = new UntilMorning(settingsFrom({ morningHour: 6 })).resolve(now)

    expect(deadline.deadline.toUTC().toISO()).toBe('2026-05-25T04:00:00.000Z')
    expect(deadline.durationMs).toBe(60 * 60 * 1000)
  })

  it('rolls the configured wall hour to the next day only after it has passed', () => {
    const now = DateTime.fromISO('2026-05-25T07:00:00', { zone: 'Europe/Amsterdam' })
    const deadline = new UntilMorning(settingsFrom({ morningHour: 6 })).resolve(now)

    expect(deadline.deadline.toUTC().toISO()).toBe('2026-05-26T04:00:00.000Z')
    expect(deadline.durationMs).toBe(23 * 60 * 60 * 1000)
  })

  it('interprets a fixed hour across a DST transition in the user zone', () => {
    const beforeTransitionHour = DateTime.fromISO('2026-03-29T05:05:00', { zone: 'Europe/Berlin' })
    const before = new UntilMorning(settingsFrom({ morningHour: 6 })).resolve(beforeTransitionHour)
    expect(before.deadline.toUTC().toISO()).toBe('2026-03-29T04:00:00.000Z')
    expect(Math.round(before.durationMs)).toBe(55 * 60 * 1000)

    const afterTransitionHour = DateTime.fromISO('2026-03-29T06:30:00', { zone: 'Europe/Berlin' })
    const after = new UntilMorning(settingsFrom({ morningHour: 6 })).resolve(afterTransitionHour)
    expect(after.deadline.toUTC().toISO()).toBe('2026-03-30T04:00:00.000Z')
  })

  it('gives a recoverable fallback when a polar date has no sunrise event', () => {
    const now = DateTime.fromISO('2026-12-21T12:00:00', { zone: 'UTC' })
    const untilMorning = new UntilMorning(
      settingsFrom({ morningHour: 'sunrise', posLatitude: 80, posLongitude: 0 }),
      { sunrise: () => 'SUN_LOW' }
    )
    const deadline = untilMorning.resolve(now)

    expect(deadline.fallbackReason).toBe('no-sunrise-within-year')
    expect(deadline.deadline.isValid).toBe(true)
    expect(deadline.recoverable).toBe(true)
  })

  it('falls back to the morning hour for invalid coordinates', () => {
    const now = DateTime.fromISO('2026-06-15T05:00:00', { zone: 'UTC' })
    const deadline = new UntilMorning(settingsFrom({
      morningHour: 'sunrise',
      posLatitude: 999,
      posLongitude: 0
    })).resolve(now)

    expect(deadline.fallbackReason).toBe('invalid-coordinates')
    expect(deadline.kind).toBe('clock')
    expect(deadline.durationMs).toBe(60 * 60 * 1000)
  })

  it('stores the absolute sunrise deadline and consumes the pause only once', () => {
    const deadlineEpoch = Date.parse('2026-06-15T03:34:34.000Z')
    const deadline = {
      kind: 'sunrise',
      zone: 'UTC',
      durationMs: 2074000,
      deadlineAt: '2026-06-15T03:34:34.000+00:00',
      deadlineEpoch,
      configuredHour: 'sunrise',
      latitude: 40,
      longitude: 14,
      solarEvent: { at: '2026-06-15T03:34:34.000Z' }
    }
    const data = {}
    const store = new PauseStateStore({
      get: (key) => data[key] ?? null,
      set: (key, value) => { data[key] = value }
    })
    const record = createMorningPauseRecord(deadline, {
      source: 'tray',
      now: Date.parse('2026-06-15T03:00:00Z')
    })
    store.arm(record)

    expect(store.read().kind).toBe('morning')
    expect(store.read().policy.strategy).toBe('sunrise')
    expect(isPauseDue(store.read(), deadlineEpoch)).toBe(true)
    expect(store.consume(deadlineEpoch).status).toBe('consumed')
    expect(store.consume(deadlineEpoch + 1000)).toBeNull()
  })
})
