import Scheduler from './utils/scheduler.js'
import EventEmitter from 'events'
import NaturalBreaksManager from './utils/naturalBreaksManager.js'
import DndManager from './utils/dndManager.js'
import AppExclusionsManager from './utils/appExclusionsManager.js'
import log from 'electron-log/main.js'

class BreaksPlanner extends EventEmitter {
  constructor (settings) {
    super()
    this.settings = settings
    this.breakNumber = 0
    this.postponesNumber = 0
    this.scheduler = null
    this.isPaused = false
    this.pollersSuspended = false
    this.blockingReasons = new Set()
    this.naturalBreaksManager = new NaturalBreaksManager(settings)
    this.dndManager = new DndManager(settings)
    this.appExclusionsManager = new AppExclusionsManager(settings)

    this.on('miniBreakStarted', (shouldPlaySound) => {
      const interval = this.settings.get('miniBreakDuration')
      this.scheduler = new Scheduler(() => this.emit('finishMiniBreak', shouldPlaySound, true), interval, 'finishMiniBreak')
      this.scheduler.plan()
    })

    this.on('longBreakStarted', (shouldPlaySound) => {
      const interval = this.settings.get('longBreakDuration')
      this.scheduler = new Scheduler(() => this.emit('finishLongBreak', shouldPlaySound, true), interval, 'finishLongBreak')
      this.scheduler.plan()
    })

    this.naturalBreaksManager.on('clearBreakScheduler', () => {
      this._addBlockingReason('idle', 'pausing breaks because of idle time')
    })

    this.naturalBreaksManager.on('naturalBreakFinished', () => {
      this._removeBlockingReason('idle', 'resuming breaks after idle time')
    })

    this.dndManager.on('dndStarted', () => {
      this._addBlockingReason('dnd', 'pausing breaks for Do Not Disturb')
    })

    this.dndManager.on('dndFinished', () => {
      this._removeBlockingReason('dnd', 'resuming breaks for Do Not Disturb')
    })

    this.appExclusionsManager.on('appExclusionStarted', (rule, exclusion) => {
      if (rule === 'pause') {
        if (this._isBreakRunning()) {
          if (this.scheduler.reference === 'finishLongBreak') {
            this.emit('finishLongBreak', false, false)
          } else {
            this.emit('finishMiniBreak', false, false)
          }
          log.info(`Stretchly: closing current and pausing breaks as 'pause' exclusion found running: '${exclusion}'`)
        } else {
          log.info(`Stretchly: pausing breaks as 'pause' exclusion found running: '${exclusion}'`)
        }
        this._addBlockingReason('appExclusion', undefined, { whileBreakRunning: true })
      } else if (rule === 'resume') {
        this._removeBlockingReason('appExclusion', `resuming breaks as 'resume' exclusion found running: '${exclusion}'`)
      }
    })

    this.appExclusionsManager.on('appExclusionFinished', (rule) => {
      if (rule === 'pause') {
        this._removeBlockingReason('appExclusion', "resuming breaks as no 'pause' exclusion found running")
      } else if (rule === 'resume') {
        this._addBlockingReason('appExclusion', "pausing breaks as no 'resume' exclusion found running")
      }
    })

  }

  nextBreak () {
    this.postponesNumber = 0
    if (this.scheduler) this.scheduler.cancel()
    const shouldLongBreak = this.settings.get('longBreak')
    const shouldMiniBreak = this.settings.get('miniBreak')
    const interval = this.settings.get('miniBreakInterval')
    const longBreakNotification = this.settings.get('longBreakNotification')
    const longBreakNotificationInterval = this.settings.get('longBreakNotificationInterval')
    const miniBreakNotification = this.settings.get('miniBreakNotification')
    const miniBreakNotificationInterval = this.settings.get('miniBreakNotificationInterval')
    if (!shouldLongBreak && shouldMiniBreak) {
      if (miniBreakNotification) {
        this.scheduler = new Scheduler(() => this.emit('startMiniBreakNotification'), interval - miniBreakNotificationInterval, 'startMiniBreakNotification')
      } else {
        this.scheduler = new Scheduler(() => this.emit('startMiniBreak'), interval, 'startMiniBreak')
      }
    } else if (shouldLongBreak && !shouldMiniBreak) {
      if (longBreakNotification) {
        this.scheduler = new Scheduler(() => this.emit('startLongBreakNotification'), interval * (this.settings.get('longBreakInterval') + 1) - longBreakNotificationInterval, 'startLongBreakNotification')
      } else {
        this.scheduler = new Scheduler(() => this.emit('startLongBreak'), interval * (this.settings.get('longBreakInterval') + 1), 'startLongBreak')
      }
    } else if (shouldLongBreak && shouldMiniBreak) {
      this.breakNumber = this.breakNumber + 1
      const longBreakInterval = this.settings.get('longBreakInterval') + 1
      if (this.breakNumber % longBreakInterval === 0) {
        if (longBreakNotification) {
          this.scheduler = new Scheduler(() => this.emit('startLongBreakNotification'), interval - longBreakNotificationInterval, 'startLongBreakNotification')
        } else {
          this.scheduler = new Scheduler(() => this.emit('startLongBreak'), interval, 'startLongBreak')
        }
      } else {
        if (miniBreakNotification) {
          this.scheduler = new Scheduler(() => this.emit('startMiniBreakNotification'), interval - miniBreakNotificationInterval, 'startMiniBreakNotification')
        } else {
          this.scheduler = new Scheduler(() => this.emit('startMiniBreak'), interval, 'startMiniBreak')
        }
      }
    }
    this.scheduler.plan()
  }

  nextBreakAfterNotification () {
    this.scheduler.cancel()
    const scheduledBreakType = this.scheduledBreakType
    const breakNotificationInterval = this.settings.get(`${scheduledBreakType}NotificationInterval`)
    const eventName = `start${scheduledBreakType.charAt(0).toUpperCase() + scheduledBreakType.slice(1)}`
    this.scheduler = new Scheduler(() => this.emit(eventName), breakNotificationInterval, eventName)
    this.scheduler.plan()
  }

  postponeCurrentBreak () {
    this.scheduler.cancel()
    this.postponesNumber += 1
    let postponeTime, eventName
    const scheduledBreakType = this.scheduledBreakType
    const notification = this.settings.get(`${scheduledBreakType}Notification`)
    if (notification && this.settings.get(`${scheduledBreakType}PostponeTime`) > this.settings.get(`${scheduledBreakType}NotificationInterval`)) {
      postponeTime = this.settings.get(`${scheduledBreakType}PostponeTime`) - this.settings.get(`${scheduledBreakType}NotificationInterval`)
      eventName = `start${scheduledBreakType.charAt(0).toUpperCase() + scheduledBreakType.slice(1)}Notification`
    } else {
      postponeTime = this.settings.get(`${scheduledBreakType}PostponeTime`)
      eventName = `start${scheduledBreakType.charAt(0).toUpperCase() + scheduledBreakType.slice(1)}`
    }
    this.scheduler = new Scheduler(() => this.emit(eventName), postponeTime, eventName)
    this.scheduler.plan()
    this.emit('updateToolTip')
  }

  skipToMiniBreak (delay = 100) {
    this.scheduler.cancel()
    const shouldLongBreak = this.settings.get('longBreak')
    const shouldMiniBreak = this.settings.get('miniBreak')
    if (shouldLongBreak && shouldMiniBreak) {
      const longBreakInterval = this.settings.get('longBreakInterval') + 1
      if (this.breakNumber % longBreakInterval === 0) {
        this.breakNumber = 1
      }
    }
    this.scheduler = new Scheduler(() => this.emit('startMiniBreak'), delay, 'startMiniBreak')
    this.scheduler.plan()
    this.emit('updateToolTip')
  }

  skipToLongBreak (delay = 100) {
    this.scheduler.cancel()
    const shouldLongBreak = this.settings.get('longBreak')
    const shouldMiniBreak = this.settings.get('miniBreak')
    if (shouldLongBreak && shouldMiniBreak) {
      const longBreakInterval = this.settings.get('longBreakInterval') + 1
      this.breakNumber = longBreakInterval
    }
    this.scheduler = new Scheduler(() => this.emit('startLongBreak'), delay, 'startLongBreak')
    this.scheduler.plan()
    this.emit('updateToolTip')
  }

  clear () {
    if (this.scheduler) this.scheduler.cancel()
    this.breakNumber = 0
    this.postponesNumber = 0
  }

  get isBlocked () {
    return this.blockingReasons.size > 0
  }

  _isBreakRunning () {
    return this.scheduler?.reference === 'finishMiniBreak' ||
      this.scheduler?.reference === 'finishLongBreak'
  }

  _addBlockingReason (reason, message, { whileBreakRunning = false } = {}) {
    if (this.blockingReasons.has(reason)) return
    if (this._isBreakRunning() && !whileBreakRunning) return
    this.blockingReasons.add(reason)
    if (this.scheduler && this.scheduler.reference !== null) {
      this.clear()
    }
    if (message) log.info(`Stretchly: ${message}`)
    this.emit('updateToolTip')
  }

  _removeBlockingReason (reason, message) {
    if (!this.blockingReasons.has(reason)) return
    this.blockingReasons.delete(reason)
    if (message) log.info(`Stretchly: ${message}`)
    if (!this.isBlocked && !this.isPaused) {
      this.nextBreak()
    }
    this.emit('updateToolTip')
  }

  pause (milliseconds) {
    this.clear()
    this.isPaused = true
    this.pollersSuspended = true
    this.settings.set('pausedIndefinitely', milliseconds === 1)
    this.naturalBreaksManager.stop({ preserveState: true })
    this.dndManager.stop({ preserveState: true })
    this.appExclusionsManager.stop({ preserveState: true })
    if (milliseconds !== 1) {
      this.scheduler = new Scheduler(() => this.emit('resumeBreaks'), milliseconds, 'resumeBreaks')
      this.scheduler.plan()
    }
  }

  resume () {
    if (this.scheduler) this.scheduler.cancel()
    this.isPaused = false
    this.settings.set('pausedIndefinitely', false)
    if (this.pollersSuspended) {
      this.pollersSuspended = false
      if (this.settings.get('naturalBreaks')) this.naturalBreaksManager.start()
      if (this.settings.get('monitorDnd')) this.dndManager.start()
      this.appExclusionsManager.reinitialize(this.settings)
    }
    this._syncBlockingReasons()
    if (!this.isBlocked) {
      this.nextBreak()
    }
  }

  _syncBlockingReasons () {
    if (this.naturalBreaksManager.isSchedulerCleared) {
      this.blockingReasons.add('idle')
    } else {
      this.blockingReasons.delete('idle')
    }
    if (this.dndManager.isOnDnd) {
      this.blockingReasons.add('dnd')
    } else {
      this.blockingReasons.delete('dnd')
    }
    if (this.appExclusionsManager.isSchedulerCleared) {
      this.blockingReasons.add('appExclusion')
    } else {
      this.blockingReasons.delete('appExclusion')
    }
  }

  syncBlockingReasons () {
    this._syncBlockingReasons()
  }

  keepPausedAfterSettingsChange () {
    // Monitoring stays stopped while paused; resume() restarts it from current settings.
    this.pollersSuspended = true
  }

  correctScheduler () {
    if (this.scheduler) this.scheduler.correct()
  }

  reset () {
    if (this.isPaused) return
    this.blockingReasons.clear()
    this.clear()
    this.nextBreak()
    this.emit('updateToolTip')
  }

  get scheduledBreakType () {
    const shouldLongBreak = this.settings.get('longBreak')
    const shouldMiniBreak = this.settings.get('miniBreak')
    const longBreakInterval = this.settings.get('longBreakInterval') + 1
    let scheduledBreakType
    if (shouldLongBreak && shouldMiniBreak) {
      scheduledBreakType = this.breakNumber % longBreakInterval !== 0 ? 'miniBreak' : 'longBreak'
    } else if (!shouldLongBreak) {
      scheduledBreakType = 'miniBreak'
    } else if (!shouldMiniBreak) {
      scheduledBreakType = 'longBreak'
    }
    return scheduledBreakType
  }

  naturalBreaks (shouldUse) {
    if (shouldUse) {
      this.naturalBreaksManager.start()
    } else {
      this.naturalBreaksManager.stop()
      this.blockingReasons.delete('idle')
      if (!this.isPaused && !this.isBlocked && this.scheduler && this.scheduler.reference === null) {
        this.nextBreak()
      }
    }
  }

  doNotDisturb (shouldUse) {
    if (shouldUse) {
      this.dndManager.start()
    } else {
      this.dndManager.stop()
      this.blockingReasons.delete('dnd')
      if (!this.isPaused && !this.isBlocked && this.scheduler && this.scheduler.reference === null) {
        this.nextBreak()
      }
    }
  }

  get timeToNextBreak () {
    if (!this.scheduler) return null
    if (this.scheduler.reference === 'startMiniBreak' || this.scheduler.reference === 'startLongBreak') {
      return this.scheduler.timeLeft
    }
    if (this.scheduler.reference === 'startLongBreakNotification') {
      return this.scheduler.timeLeft + (this.settings.get('longBreakNotification')
        ? this.settings.get('longBreakNotificationInterval')
        : 0)
    }
    if (this.scheduler.reference === 'startMiniBreakNotification') {
      return this.scheduler.timeLeft + (this.settings.get('miniBreakNotification')
        ? this.settings.get('miniBreakNotificationInterval')
        : 0)
    }
    return null
  }

  get _progressInterval () {
    if (!this.scheduler) return null
    const { reference, delay } = this.scheduler

    if (reference === 'startMiniBreak' || reference === 'startLongBreak') {
      return delay
    }

    if (reference === 'startLongBreakNotification') {
      return delay + this.settings.get('longBreakNotificationInterval')
    }

    if (reference === 'startMiniBreakNotification') {
      return delay + this.settings.get('miniBreakNotificationInterval')
    }

    return null
  }

  get progressPercentage () {
    const total = this._progressInterval
    const remaining = this.timeToNextBreak
    if (total === null || total <= 0 || remaining === null) return 0

    const progress = 1 - (remaining / total)
    return Math.max(0, Math.min(100, Math.round(progress * 100)))
  }
}

export default BreaksPlanner
