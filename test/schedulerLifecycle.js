import { afterEach, describe, expect, it, vi } from 'vitest'
import Scheduler from '../app/utils/scheduler.js'

describe('Scheduler lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('coalesces repeated planning calls into one callback', () => {
    vi.useFakeTimers()
    let calls = 0
    const scheduler = new Scheduler(() => { calls += 1 }, 1000, 'resumeBreaks')

    scheduler.plan(1000)
    scheduler.plan(1000)
    vi.advanceTimersByTime(1001)

    expect(calls).toBe(1)
  })

  it('cancels a planned callback', () => {
    vi.useFakeTimers()
    let calls = 0
    const scheduler = new Scheduler(() => { calls += 1 }, 1000)

    scheduler.plan()
    scheduler.cancel()
    vi.advanceTimersByTime(2000)

    expect(calls).toBe(0)
  })

  it('corrects the remaining wall-clock deadline without duplicate callbacks', () => {
    vi.useFakeTimers()
    let calls = 0
    const scheduler = new Scheduler(() => { calls += 1 }, 1000)

    scheduler.plan()
    vi.advanceTimersByTime(200)
    scheduler.correct()
    vi.advanceTimersByTime(799)
    expect(calls).toBe(0)

    vi.advanceTimersByTime(2)
    expect(calls).toBe(1)
  })

  it('uses zero remaining time after a deadline is overdue', () => {
    vi.useFakeTimers()
    let calls = 0
    const scheduler = new Scheduler(() => { calls += 1 }, 1000)

    scheduler.plan()
    vi.advanceTimersByTime(5000)
    scheduler.correct()
    vi.advanceTimersByTime(1)

    expect(calls).toBe(1)
  })
})
