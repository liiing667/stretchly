export const PAUSE_STATE_KEY = 'activePause'
export const PAUSE_RECORD_VERSION = 1

export function createPauseId () {
  return `pause-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function normalizePauseRecord (record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return null
  }
  if (typeof record.id !== 'string' || record.id.length === 0) {
    return null
  }
  if (!['active', 'consumed', 'cancelled'].includes(record.status)) {
    return null
  }

  const deadlineEpoch = Number.isFinite(record.deadlineEpoch) ? record.deadlineEpoch : null
  return {
    version: PAUSE_RECORD_VERSION,
    id: record.id,
    kind: typeof record.kind === 'string' ? record.kind : 'timed',
    policy: record.policy && typeof record.policy === 'object' && !Array.isArray(record.policy)
      ? record.policy
      : null,
    status: record.status,
    source: typeof record.source === 'string' ? record.source : null,
    startedAt: typeof record.startedAt === 'string' ? record.startedAt : null,
    deadlineAt: typeof record.deadlineAt === 'string'
      ? record.deadlineAt
      : deadlineEpoch === null ? null : new Date(deadlineEpoch).toISOString(),
    deadlineEpoch,
    durationMs: Number.isFinite(record.durationMs) ? record.durationMs : null,
    zone: typeof record.zone === 'string' ? record.zone : null,
    consumedAt: typeof record.consumedAt === 'string' ? record.consumedAt : null,
    cancelledAt: typeof record.cancelledAt === 'string' ? record.cancelledAt : null
  }
}

export function createPauseRecord (input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now()
  const durationMs = Number.isFinite(input.durationMs) ? input.durationMs : null
  const deadlineEpoch = Number.isFinite(input.deadlineEpoch)
    ? input.deadlineEpoch
    : durationMs === null ? null : now + durationMs

  return normalizePauseRecord({
    version: PAUSE_RECORD_VERSION,
    id: input.id ?? createPauseId(),
    kind: input.kind ?? 'timed',
    policy: input.policy ?? null,
    status: input.status ?? 'active',
    source: input.source ?? null,
    startedAt: input.startedAt ?? new Date(now).toISOString(),
    deadlineAt: input.deadlineAt ?? (deadlineEpoch === null ? null : new Date(deadlineEpoch).toISOString()),
    deadlineEpoch,
    durationMs,
    zone: input.zone ?? null,
    consumedAt: input.consumedAt ?? null,
    cancelledAt: input.cancelledAt ?? null
  })
}

export function createMorningPauseRecord (deadline, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  return createPauseRecord({
    id: options.id,
    now,
    source: options.source ?? 'tray',
    kind: 'morning',
    zone: deadline.zone ?? null,
    durationMs: deadline.durationMs,
    deadlineEpoch: deadline.deadlineEpoch,
    deadlineAt: deadline.deadlineAt,
    policy: {
      strategy: deadline.kind === 'sunrise' ? 'sunrise' : 'morning-hour',
      configuredHour: deadline.configuredHour ?? null,
      zone: deadline.zone ?? null,
      latitude: Number.isFinite(deadline.latitude) ? deadline.latitude : null,
      longitude: Number.isFinite(deadline.longitude) ? deadline.longitude : null,
      solarEvent: deadline.solarEvent ?? null,
      noEventCode: deadline.noEventCode ?? null,
      fallbackReason: deadline.fallbackReason ?? null,
      searchedDays: Number.isFinite(deadline.searchedDays) ? deadline.searchedDays : 0
    }
  })
}

export function isPauseDue (record, now = Date.now()) {
  const normalized = normalizePauseRecord(record)
  return normalized?.status === 'active' &&
    normalized.deadlineEpoch !== null &&
    now >= normalized.deadlineEpoch
}

export class PauseStateStore {
  constructor (settings) {
    this.settings = settings
    this.record = this.read()
  }

  read () {
    return normalizePauseRecord(this.settings?.get?.(PAUSE_STATE_KEY) ?? null)
  }

  write (record) {
    this.record = normalizePauseRecord(record)
    this.settings.set(PAUSE_STATE_KEY, this.record)
    return this.record
  }

  arm (record) {
    return this.write({ ...record, status: 'active' })
  }

  adopt (record) {
    return this.write(record)
  }

  consume (now = Date.now()) {
    const current = this.read()
    if (!current || current.status !== 'active' || current.deadlineEpoch === null ||
      now < current.deadlineEpoch) {
      return null
    }
    return this.write({
      ...current,
      status: 'consumed',
      consumedAt: new Date(now).toISOString()
    })
  }

  cancel (now = Date.now()) {
    const current = this.read()
    if (!current) {
      return null
    }
    this.settings.set(PAUSE_STATE_KEY, null)
    this.record = null
    return {
      ...current,
      status: 'cancelled',
      cancelledAt: new Date(now).toISOString()
    }
  }

  clear () {
    this.settings.set(PAUSE_STATE_KEY, null)
    this.record = null
  }
}
