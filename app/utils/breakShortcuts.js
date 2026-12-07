import { UntilMorning } from './untilMorning.js'
import { pauseBreaksDurations } from './pauseBreaksSettings.js'

// Keys are the names of shortcuts in the settings,
// values are break pause intervals in milliseconds (or null if not applicable)
const shortcuts = {
  pauseBreaksUntilMorningShortcut: null,
  pauseBreaksToggleShortcut: 1, // 1 means pause indefinitely
  skipToNextScheduledBreakShortcut: null,
  skipToNextMiniBreakShortcut: null,
  skipToNextLongBreakShortcut: null,
  resetBreaksShortcut: null,
  startLastBreakAgainShortcut: null
}

function calculateInterval (name, settings) {
  if (name === 'pauseBreaksUntilMorningShortcut') {
    return new UntilMorning(settings).msToSunrise()
  }

  return shortcuts[name]
}

function onShortcut ({ name, duration, settings, log, breakPlanner, functions }) {
  switch (name) {
    case 'pauseBreaksToggleShortcut':
      if (breakPlanner.isPaused) {
        log.info('Stretchly: resuming breaks by shortcut')
        functions.resumeBreaks(false)
      } else {
        log.info('Stretchly: pausing breaks by shortcut')
        functions.pauseBreaks(1)
      }
      break
    case 'skipToNextScheduledBreakShortcut':
      log.info('Stretchly: skipping to next scheduled break by shortcut')
      if (breakPlanner.scheduledBreakType === 'longBreak') {
        functions.skipToLongBreak()
      } else if (breakPlanner.scheduledBreakType === 'miniBreak') {
        functions.skipToMiniBreak()
      }
      break
    case 'skipToNextMiniBreakShortcut':
      log.info('Stretchly: skipping to next Mini break by shortcut')
      functions.skipToMiniBreak()
      break
    case 'skipToNextLongBreakShortcut':
      log.info('Stretchly: skipping to next Long break by shortcut')
      functions.skipToLongBreak()
      break
    case 'resetBreaksShortcut':
      log.info('Stretchly: resetting breaks by shortcut')
      functions.resetBreaks()
      break
    case 'startLastBreakAgainShortcut':
      log.info('Stretchly: starting last break again by shortcut')
      functions.startLastBreakAgain()
      break
    default: {
      log.info(`Stretchly: pausing breaks by shortcut (${name})`)
      const interval = duration ?? calculateInterval(name, settings)
      functions.pauseBreaks(interval)
      break
    }
  }
}

function setupBreak ({
  name, duration, shortcutText, settings, log, globalShortcut,
  breakPlanner, functions, isActive = () => true
}) {
  if (!shortcutText) return false

  let shortcut
  try {
    shortcut = globalShortcut.register(shortcutText, () => {
      if (!isActive()) {
        log.info(`Stretchly: ignoring stale ${name} shortcut (${shortcutText})`)
        return
      }
      onShortcut({ name, duration, settings, log, breakPlanner, functions })
    })
  } catch (error) {
    log.warn(`Stretchly: ${name} registration failed (${shortcutText}): ${error.message}`)
    return false
  }

  if (shortcut) {
    log.info(`Stretchly: ${name} registration successful (${shortcutText})`)
    return true
  } else {
    log.warn(`Stretchly: ${name} registration failed (${shortcutText})`)
    return false
  }
}

function collectBreakShortcuts (settings) {
  const entries = []
  for (const name of Object.keys(shortcuts)) {
    const shortcutText = settings.get(name)
    if (!shortcutText) continue
    entries.push({ name, duration: undefined, shortcutText })
  }
  for (const { duration, shortcut } of pauseBreaksDurations(settings)) {
    if (!shortcut) continue
    entries.push({ name: 'pauseBreaksDurations', duration, shortcutText: shortcut })
  }
  return entries
}

function registerShortcutEntries ({
  entries, settings, log, globalShortcut, breakPlanner, functions, isActive
}) {
  const registered = []
  for (const entry of entries) {
    const success = setupBreak({
      ...entry,
      settings,
      log,
      globalShortcut,
      breakPlanner,
      functions,
      isActive
    })
    if (!success) {
      for (const registeredEntry of registered) {
        globalShortcut.unregister(registeredEntry.shortcutText)
      }
      return { success: false, entries: [], failedEntry: entry }
    }
    registered.push(entry)
  }
  return { success: true, entries: registered }
}

function registerBreakShortcuts ({
  settings, log, globalShortcut, breakPlanner, functions, isActive
}) {
  return registerShortcutEntries({
    entries: collectBreakShortcuts(settings),
    settings,
    log,
    globalShortcut,
    breakPlanner,
    functions,
    isActive
  })
}

function replaceBreakShortcuts ({
  oldEntries = [], newEntries, settings, log, globalShortcut,
  breakPlanner, functions, isActive
}) {
  for (const entry of oldEntries) {
    globalShortcut.unregister(entry.shortcutText)
  }

  const registration = registerShortcutEntries({
    entries: newEntries,
    settings,
    log,
    globalShortcut,
    breakPlanner,
    functions,
    isActive
  })

  if (registration.success) {
    return registration
  }

  const rollback = registerShortcutEntries({
    entries: oldEntries,
    settings,
    log,
    globalShortcut,
    breakPlanner,
    functions,
    isActive: () => true
  })

  return {
    success: false,
    entries: rollback.success ? oldEntries : [],
    failedEntry: registration.failedEntry,
    rollbackRestored: rollback.success
  }
}

export {
  calculateInterval,
  collectBreakShortcuts,
  onShortcut,
  registerBreakShortcuts,
  registerShortcutEntries,
  replaceBreakShortcuts,
  setupBreak
}
