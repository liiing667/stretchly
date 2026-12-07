import EventEmitter from 'events'
import log from 'electron-log/main.js'
import psList from 'ps-list'
import {
  evaluateAppExclusions,
  normalizeAppExclusions
} from './workScenes.js'

class AppExclusionsManager extends EventEmitter {
  constructor (settings, { psListFunction = psList } = {}) {
    super()
    this.timer = null
    this.checking = false
    this.activeRules = []
    this.evaluation = null
    this.psListFunction = psListFunction
    this.appExclusionsCheckInterval = settings.get('appExclusionsCheckInterval')
    this.applyPlan({
      appExclusions: settings.get('appExclusions'),
      revision: settings.get('workSceneRevision')
    })
  }

  get appExclusion () {
    return this.activeRules[0]
  }

  get revision () {
    return this.planRevision
  }

  applyPlan ({ appExclusions, revision = 0 }) {
    clearInterval(this.timer)
    this.timer = null
    this.planRevision = Number.isInteger(revision) ? revision : 0
    this.activeRules = normalizeAppExclusions(appExclusions).filter(rule => rule.active)
    this.evaluation = null
    this.isOnAppExclusion = false
    this.schedulerCleared = false
    const plan = {
      revision: this.planRevision,
      appExclusions: normalizeAppExclusions(appExclusions)
    }
    this.plan = plan
    if (this.activeRules.length > 0) {
      this.start()
    }
    return plan
  }

  reinitialize (settings) {
    this.appExclusionsCheckInterval = settings.get('appExclusionsCheckInterval')
    return this.applyPlan({
      appExclusions: settings.get('appExclusions'),
      revision: settings.get('workSceneRevision')
    })
  }

  start () {
    if (this.timer) return
    this._checkRunningExceptions()
    log.info('Stretchly: starting App exclusions monitoring')
  }

  stop () {
    if (!this.timer) return
    clearInterval(this.timer)
    this.timer = null
    log.info('Stretchly: stopping App exclusions monitoring')
  }

  reset () {
    this.isOnAppExclusion = false
    this.evaluation = null
    this.schedulerCleared = false
  }

  async _runningAppExclusion () {
    const runningCommands = await this.psListFunction()
    return evaluateAppExclusions(this.activeRules, runningCommands)
  }

  _checkRunningExceptions () {
    this._poll()
    this.timer = setInterval(() => {
      this._poll()
    }, this.appExclusionsCheckInterval)
  }

  async _poll () {
    if (this.checking) return
    this.checking = true
    try {
      const evaluation = await this._runningAppExclusion()
      this._applyEvaluation(evaluation)
    } catch (error) {
      log.error('Stretchly: could not check app exclusions', error)
    } finally {
      this.checking = false
    }
  }

  _applyEvaluation (evaluation) {
    const wasCleared = this.schedulerCleared
    this.evaluation = evaluation
    this.isOnAppExclusion = evaluation.isOnAppExclusion
    this.schedulerCleared = evaluation.shouldPause

    if (!wasCleared && this.schedulerCleared) {
      this.emit('appExclusionStarted', 'pause', this._evaluationDescription(evaluation))
    } else if (wasCleared && !this.schedulerCleared) {
      this.emit('appExclusionFinished', 'pause')
    }
    this.emit('appExclusionStateChanged', evaluation)
  }

  _evaluationDescription (evaluation) {
    const matched = evaluation.matches
      .filter(match => match.matched)
      .map(match => match.matchedCommands.map(item => item.command))
      .flat()
    if (matched.length > 0) return matched.join(', ')
    return evaluation.reason
  }

  get isSchedulerCleared () {
    if (this.activeRules.length === 0) return false
    return this.schedulerCleared
  }
}

export default AppExclusionsManager
