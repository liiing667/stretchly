import { formatTimeIn } from './utils.js'

class StatusMessages {
  constructor ({ breakPlanner, settings, i18next, humanizeDuration }) {
    this.reference = breakPlanner.scheduler.reference
    this.blockingReasons = breakPlanner.blockingReasons
    this.timeLeft = breakPlanner.scheduler.timeLeft
    this.timeToNextBreak = breakPlanner.timeToNextBreak
    this.isPaused = breakPlanner.isPaused
    this.breakNumber = breakPlanner.breakNumber
    this.settings = settings
    this.i18next = i18next
    this.humanizeDuration = humanizeDuration
  }

  get blockingMessages () {
    const messages = []
    if (this.blockingReasons.has('dnd')) {
      messages.push(this.i18next.t('statusMessages.dndMode'))
    }
    if (this.blockingReasons.has('idle')) {
      messages.push(this.i18next.t('statusMessages.idleMode'))
    }
    if (this.blockingReasons.has('appExclusion')) {
      messages.push(this.i18next.t('statusMessages.appExclusion'))
    }
    return messages
  }

  get trayMessage () {
    let message = ''
    if (this.reference === 'finishMiniBreak' || this.reference === 'finishLongBreak') {
      return message
    }

    if (this.isPaused) {
      if (this.timeLeft) {
        message += this.i18next.t('statusMessages.paused') + ' - ' +
          this.i18next.t('statusMessages.resuming') + ' ' +
          formatTimeIn(this.timeLeft, this.settings.get('language'), this.i18next, this.humanizeDuration)
        return message
      } else {
        message += this.i18next.t('statusMessages.paused') + ' ' +
          this.i18next.t('statusMessages.indefinitely')
        return message
      }
    }

    const blockingMessages = this.blockingMessages
    if (blockingMessages.length > 0) {
      return this.i18next.t('statusMessages.paused') + ' - ' + blockingMessages.join(', ')
    }

    const longBreakInterval = this.settings.get('longBreakInterval') + 1
    const breakNumber = this.breakNumber % longBreakInterval

    if (this.reference === 'startLongBreak' || this.reference === 'startLongBreakNotification') {
      message += this.i18next.t('statusMessages.nextLongBreak') + ' ' +
        formatTimeIn(this.timeToNextBreak, this.settings.get('language'), this.i18next, this.humanizeDuration)
      return message
    }

    if (this.reference === 'startMiniBreak' || this.reference === 'startMiniBreakNotification') {
      message += this.i18next.t('statusMessages.nextMiniBreak') + ' ' +
        formatTimeIn(this.timeToNextBreak, this.settings.get('language'), this.i18next, this.humanizeDuration)
      if (this.settings.get('longBreak')) {
        message += '\n' + this.i18next.t('statusMessages.nextLongBreak') + ' ' +
          this.i18next.t('statusMessages.afterMiniBreak', { count: longBreakInterval - breakNumber })
      }
      return message
    }

    return message
  }
}

export default StatusMessages
