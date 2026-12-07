import { DateTime } from 'luxon'
import MeeusSunMoon from 'meeussunmoon'
import log from 'electron-log/main.js'

const MAX_SUNRISE_SEARCH_DAYS = 366
const FALLBACK_MORNING_HOUR = 6

const isValidSolarEvent = (event) =>
  Boolean(event) && typeof event.toMillis === 'function' && event.isValid

class UntilMorning {
  constructor (settings, options = {}) {
    this.settings = settings
    this.options = options
  }

  currentTime () {
    return this.options.now ? this.options.now() : DateTime.now()
  }

  resolve (now = this.currentTime()) {
    const morningHour = this.settings.get('morningHour')
    if (morningHour === 'sunrise') {
      return this.resolveSunrise(now)
    }
    return this.resolveClockHour(now, morningHour)
  }

  msToSunrise (now = this.currentTime()) {
    return this.resolve(now).durationMs
  }

  resolveClockHour (now, morningHour, extra = {}) {
    const hour = Number(morningHour)
    const normalizedHour = Number.isInteger(hour) && hour >= 0 && hour <= 23
      ? hour
      : FALLBACK_MORNING_HOUR
    const candidate = now.set({ hour: normalizedHour, minute: 0, second: 0, millisecond: 0 })
    const deadline = candidate <= now ? candidate.plus({ days: 1 }) : candidate

    return this.createDeadline({
      now,
      deadline,
      kind: 'clock',
      policy: 'morning-hour',
      configuredHour: morningHour,
      solarEvent: null,
      ...extra
    })
  }

  resolveSunrise (now) {
    const latitude = Number(this.settings.get('posLatitude'))
    const longitude = Number(this.settings.get('posLongitude'))
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      log.warn('Stretchly: invalid sunrise coordinates, falling back to the morning hour')
      return this.resolveClockHour(now, FALLBACK_MORNING_HOUR, {
        kind: 'clock',
        policy: 'morning-hour',
        configuredHour: 'sunrise',
        fallbackReason: 'invalid-coordinates',
        latitude,
        longitude
      })
    }

    const calculateSunrise = this.options.sunrise ??
      ((date, lat, long) => MeeusSunMoon.sunrise(date, lat, long))

    for (let dayOffset = 0; dayOffset <= MAX_SUNRISE_SEARCH_DAYS; dayOffset += 1) {
      const date = now.plus({ days: dayOffset })
      let event
      try {
        event = calculateSunrise(date, latitude, longitude)
      } catch (error) {
        log.warn(`Stretchly: sunrise calculation failed for ${date.toISODate()}: ${error.message}`)
        continue
      }

      if (typeof event === 'string') {
        log.info(`Stretchly: no sunrise event (${event}) on ${date.toISODate()}`)
        continue
      }
      if (!isValidSolarEvent(event)) {
        continue
      }
      if (event.toMillis() > now.toMillis()) {
        return this.createDeadline({
          now,
          deadline: event,
          kind: 'sunrise',
          policy: 'sunrise',
          configuredHour: 'sunrise',
          latitude,
          longitude,
          searchedDays: dayOffset,
          solarEvent: {
            at: event.toISO(),
            hour: event.hour,
            minute: event.minute,
            second: event.second
          }
        })
      }
    }

    log.warn('Stretchly: no sunrise found within one year, using the fallback morning hour')
    return this.resolveClockHour(now, FALLBACK_MORNING_HOUR, {
      kind: 'clock',
      policy: 'morning-hour',
      configuredHour: 'sunrise',
      fallbackReason: 'no-sunrise-within-year',
      latitude,
      longitude
    })
  }

  createDeadline ({ now, deadline, ...details }) {
    const zone = now.zoneName ?? now.zone?.name ?? null
    const result = {
      durationMs: deadline.diff(now).as('milliseconds'),
      deadline,
      deadlineAt: deadline.toISO({ suppressMilliseconds: true }),
      deadlineEpoch: deadline.toMillis(),
      zone,
      recoverable: true,
      ...details
    }

    log.info(`Stretchly: got ${deadline.toLocaleString(DateTime.DATETIME_FULL)} as morning deadline for ${now.toLocaleString(DateTime.DATETIME_FULL)} (${result.kind})`)
    return result
  }
}

export { UntilMorning }
