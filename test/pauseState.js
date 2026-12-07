import { describe, expect, it } from 'vitest'
import {
  PauseStateStore,
  createPauseRecord,
  isPauseDue,
  normalizePauseRecord
} from '../app/utils/pauseState.js'

describe('pauseState', () => {
  it('normalizes active and cancelled records', () => {
    const record = normalizePauseRecord({
      id: 'pause-1',
      status: 'active',
      kind: 'timed',
      deadlineEpoch: 1000
    })

    expect(record.deadlineAt).toBe(new Date(1000).toISOString())
    expect(normalizePauseRecord({ id: 'bad', status: 'unknown' })).toBeNull()
    expect(normalizePauseRecord(null)).toBeNull()
  })

  it('creates an absolute deadline from a duration', () => {
    const record = createPauseRecord({ now: 1000, durationMs: 5000, source: 'shortcut' })

    expect(record.deadlineEpoch).toBe(6000)
    expect(isPauseDue(record, 5999)).toBe(false)
    expect(isPauseDue(record, 6000)).toBe(true)
  })

  it('cancels the stored record and clears it from settings', () => {
    const data = { activePause: createPauseRecord({ id: 'pause-cancel', now: 0, durationMs: 1000 }) }
    const settings = {
      get: (key) => data[key] ?? null,
      set: (key, value) => { data[key] = value }
    }
    const store = new PauseStateStore(settings)

    const cancelled = store.cancel(500)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.cancelledAt).toBe(new Date(500).toISOString())
    expect(store.read()).toBeNull()
    expect(data.activePause).toBeNull()
  })
})
