import EventEmitter from 'events'
import { randomUUID } from 'node:crypto'
import psList from 'ps-list'
import log from 'electron-log/main.js'
import {
  clone,
  normalizeScene,
  normalizeShortcuts,
  previewScene,
  sceneAppExclusions,
  sceneShortcuts,
  shortcutSettings
} from './workScenes.js'
import {
  collectBreakShortcuts,
  replaceBreakShortcuts
} from './breakShortcuts.js'

function normalizeSnapshot (snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null
  if (!Number.isInteger(snapshot.revision)) return null

  return {
    id: typeof snapshot.id === 'string' ? snapshot.id : null,
    name: typeof snapshot.name === 'string' ? snapshot.name : 'Current settings',
    appExclusions: sceneAppExclusions(snapshot),
    shortcuts: sceneShortcuts(snapshot),
    revision: snapshot.revision,
    activatedAt: typeof snapshot.activatedAt === 'string' ? snapshot.activatedAt : null
  }
}

function snapshotFromScene (scene, revision) {
  return {
    id: scene.id || null,
    name: scene.name,
    appExclusions: clone(scene.appExclusions),
    shortcuts: clone(scene.shortcuts),
    revision,
    activatedAt: new Date().toISOString()
  }
}

class WorkSceneManager extends EventEmitter {
  constructor ({
    settings,
    globalShortcut,
    appExclusionsManager,
    breakPlanner,
    functions,
    currentShortcutEntries = [],
    psListFunction = psList,
    logger = log
  }) {
    super()
    this.settings = settings
    this.globalShortcut = globalShortcut
    this.appExclusionsManager = appExclusionsManager
    this.breakPlanner = breakPlanner
    this.functions = functions
    this.currentShortcutEntries = currentShortcutEntries
    this.psListFunction = psListFunction
    this.log = logger
    this.transitioning = false
    this.lastFailure = null
    this.activeWorkScene = normalizeSnapshot(settings.get('activeWorkScene'))
    this.previousWorkScene = normalizeSnapshot(settings.get('previousWorkScene'))
    this.revision = this.activeWorkScene?.revision ??
      (Number.isInteger(settings.get('workSceneRevision')) ? settings.get('workSceneRevision') : 0)
  }

  listScenes () {
    const scenes = this.settings.get('workScenes')
    if (!Array.isArray(scenes)) return []
    return scenes.map(scene => normalizeScene(scene))
  }

  captureLiveSnapshot () {
    const shortcuts = {}
    for (const key of Object.keys(normalizeShortcuts({}))) {
      shortcuts[key] = this.settings.get(key)
    }
    return {
      id: null,
      name: 'Current settings',
      appExclusions: sceneAppExclusions({ appExclusions: this.settings.get('appExclusions') }),
      shortcuts: normalizeShortcuts(shortcuts),
      revision: this.revision,
      activatedAt: null
    }
  }

  state () {
    const live = this.captureLiveSnapshot()
    return {
      scenes: this.listScenes(),
      activeWorkScene: this.activeWorkScene,
      previousWorkScene: this.previousWorkScene,
      revision: this.revision,
      liveAppExclusions: live.appExclusions,
      liveShortcuts: live.shortcuts,
      lastFailure: this.lastFailure
    }
  }

  saveScene (input) {
    const scene = normalizeScene(input)
    const now = new Date().toISOString()
    const scenes = this.listScenes()
    const existing = scenes.find(saved => saved.id === scene.id)
    if (!scene.id) scene.id = randomUUID()
    scene.createdAt = existing?.createdAt || scene.createdAt || now
    scene.updatedAt = now

    const updated = scenes.filter(saved => saved.id !== scene.id)
    updated.push(scene)
    this.settings.set('workScenes', updated)
    this._changed()
    return scene
  }

  deleteScene (id) {
    if (this.activeWorkScene?.id === id) {
      return { success: false, error: 'active-scene' }
    }
    const scenes = this.listScenes().filter(scene => scene.id !== id)
    this.settings.set('workScenes', scenes)
    this._changed()
    return { success: true }
  }

  async previewScene (input) {
    const runningProcesses = await this.psListFunction()
    return previewScene(input, runningProcesses)
  }

  async activateScene (id) {
    const scene = this.listScenes().find(saved => saved.id === id)
    if (!scene) {
      return {
        success: false,
        error: 'scene-not-found',
        message: 'The scene is not saved. Save it before activating.'
      }
    }
    return this._activate(scene, { preservePrevious: false })
  }

  async restorePrevious () {
    if (!this.previousWorkScene) {
      return {
        success: false,
        error: 'no-previous-scene',
        message: 'There is no previous scene to restore.'
      }
    }
    return this._activate(this.previousWorkScene, { preservePrevious: true })
  }

  async _activate (scene, { preservePrevious }) {
    if (this.transitioning) {
      return {
        success: false,
        error: 'activation-in-progress',
        message: 'Another scene activation is still in progress.'
      }
    }

    const previous = this.activeWorkScene || this.captureLiveSnapshot()
    const revision = (Number.isInteger(this.revision) ? this.revision : 0) + 1
    const target = normalizeScene(scene)
    const targetShortcuts = shortcutSettings(target.shortcuts)
    const targetEntries = collectBreakShortcuts(targetShortcuts)
    const previousShortcuts = shortcutSettings(previous.shortcuts)
    const previousEntries = this.currentShortcutEntries
    let shortcutResult = null
    let shortcutsApplied = false
    let appPlanApplied = false

    this.transitioning = true
    try {
      shortcutResult = replaceBreakShortcuts({
        oldEntries: previousEntries,
        newEntries: targetEntries,
        settings: targetShortcuts,
        log: this.log,
        globalShortcut: this.globalShortcut,
        breakPlanner: this.breakPlanner,
        functions: this.functions,
        isActive: () => !this.transitioning && this.revision === revision
      })

      if (!shortcutResult.success) {
        const error = new Error(`Shortcut registration failed: ${shortcutResult.failedEntry?.shortcutText || 'unknown shortcut'}`)
        error.code = 'shortcut-registration-failed'
        error.failedEntry = shortcutResult.failedEntry
        error.rollbackRestored = shortcutResult.rollbackRestored
        throw error
      }
      shortcutsApplied = true

      this.appExclusionsManager.applyPlan({
        appExclusions: target.appExclusions,
        revision
      })
      appPlanApplied = true

      const confirmed = snapshotFromScene(target, revision)
      const previousToStore = preservePrevious
        ? (this.previousWorkScene || previous)
        : previous

      const nextStore = {
        ...this.settings.store,
        activeWorkScene: confirmed,
        previousWorkScene: previousToStore,
        workSceneRevision: revision,
        appExclusions: clone(target.appExclusions),
        ...clone(target.shortcuts)
      }
      this.settings.store = nextStore

      this.currentShortcutEntries = shortcutResult.entries
      this.activeWorkScene = confirmed
      this.previousWorkScene = normalizeSnapshot(previousToStore)
      this.revision = revision
      this.lastFailure = null
      this._changed()
      this.log.info(`Stretchly: activated work scene '${target.name}' at revision ${revision}`)
      return {
        success: true,
        scene: confirmed,
        previousWorkScene: this.previousWorkScene,
        revision,
        state: this.state()
      }
    } catch (error) {
      if (shortcutsApplied) {
        const rollback = replaceBreakShortcuts({
          oldEntries: shortcutResult.entries,
          newEntries: previousEntries,
          settings: previousShortcuts,
          log: this.log,
          globalShortcut: this.globalShortcut,
          breakPlanner: this.breakPlanner,
          functions: this.functions,
          isActive: () => true
        })
        if (!rollback.success) {
          this.log.error('Stretchly: could not restore previous shortcuts after scene activation failed')
        }
        this.currentShortcutEntries = rollback.success ? previousEntries : []
      }

      if (appPlanApplied) {
        this.appExclusionsManager.applyPlan({
          appExclusions: previous.appExclusions,
          revision: this.revision
        })
      }

      this.lastFailure = {
        sceneId: target.id,
        sceneName: target.name,
        errorCode: error.code || 'activation-failed',
        message: error.message,
        failedShortcut: error.failedEntry?.shortcutText || null,
        rolledBack: true,
        at: new Date().toISOString()
      }
      this._changed()
      this.log.warn(`Stretchly: work scene '${target.name}' was not activated: ${error.message}`)
      return {
        success: false,
        error: this.lastFailure.errorCode,
        message: error.message,
        failedShortcut: this.lastFailure.failedShortcut,
        activeWorkScene: this.activeWorkScene,
        previousWorkScene: this.previousWorkScene,
        revision: this.revision,
        lastFailure: this.lastFailure,
        state: this.state()
      }
    } finally {
      this.transitioning = false
    }
  }

  _changed () {
    this.emit('changed', this.state())
  }
}

export default WorkSceneManager
