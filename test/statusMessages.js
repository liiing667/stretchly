import { describe, expect, it } from 'vitest'
import StatusMessages from '../app/utils/statusMessages.js'

const humanizeDuration = (milliseconds) => `${Math.round(milliseconds / 60000)} minutes`
const i18next = {
  t: (key, options = {}) => {
    if (options.time) {
      return `${key}:${options.time}`
    }
    return options.count ?? key
  }
}
const settings = {
  get: (key) => key === 'language' ? 'en' : null
}

const createPlanner = (overrides = {}) => ({
  scheduler: { reference: 'resumeBreaks', timeLeft: 120000 },
  timeToNextBreak: 120000,
  isPaused: true,
  pauseDeadlineEpoch: null,
  pausePolicy: null,
  breakNumber: 0,
  dndManager: { isOnDnd: false },
  appExclusionsManager: { isSchedulerCleared: false },
  ...overrides
})

describe('StatusMessages pause deadline', () => {
  it('shows the absolute sunrise deadline together with remaining time', () => {
    const deadlineEpoch = Date.now() + 34 * 60 * 1000
    const message = new StatusMessages({
      breakPlanner: createPlanner({
        pauseDeadlineEpoch: deadlineEpoch,
        pausePolicy: { strategy: 'sunrise' }
      }),
      settings,
      i18next,
      humanizeDuration
    }).trayMessage

    expect(message).toContain('statusMessages.pausedUntilSunrise:')
    expect(message).toContain('statusMessages.paused')
    expect(message).toContain('statusMessages.resuming')
    expect(message).toContain('2 minutes')
  })

  it('shows an indefinite pause when there is no deadline or remaining timer', () => {
    const message = new StatusMessages({
      breakPlanner: createPlanner({
        scheduler: { reference: null, timeLeft: false }
      }),
      settings,
      i18next,
      humanizeDuration
    }).trayMessage

    expect(message).toBe('statusMessages.paused statusMessages.indefinitely')
  })
})
