import defaultSettings from './defaultSettings.js'

const shortcutSettingKeys = [
  'pauseBreaksUntilMorningShortcut',
  'pauseBreaksToggleShortcut',
  'skipToNextScheduledBreakShortcut',
  'skipToNextMiniBreakShortcut',
  'skipToNextLongBreakShortcut',
  'resetBreaksShortcut',
  'startLastBreakAgainShortcut',
  'endBreakShortcut'
]

const workSceneShortcutKeys = [...shortcutSettingKeys, 'pauseBreaksDurations']

function clone (value) {
  return JSON.parse(JSON.stringify(value))
}

function normalizeShortcut (value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePauseDurations (entries) {
  if (!Array.isArray(entries)) {
    return clone(defaultSettings.pauseBreaksDurations)
  }

  return entries
    .filter(entry =>
      entry && Number.isInteger(entry.duration) && entry.duration > 0 &&
      entry.duration <= 2147483647 && entry.duration % 60000 === 0 &&
      (entry.shortcut === undefined || typeof entry.shortcut === 'string'))
    .map(entry => ({
      duration: entry.duration,
      shortcut: normalizeShortcut(entry.shortcut)
    }))
}

function normalizeShortcuts (shortcuts = {}) {
  const normalized = {}
  for (const key of shortcutSettingKeys) {
    normalized[key] = normalizeShortcut(shortcuts[key])
  }
  normalized.pauseBreaksDurations = normalizePauseDurations(shortcuts.pauseBreaksDurations)
  return normalized
}

function normalizeAppExclusions (rules) {
  if (!Array.isArray(rules)) return []

  return rules
    .filter(rule => rule && (rule.rule === 'pause' || rule.rule === 'resume'))
    .map(rule => ({
      rule: rule.rule,
      active: rule.active === true,
      commands: Array.isArray(rule.commands)
        ? [...new Set(rule.commands
            .filter(command => typeof command === 'string')
            .map(command => command.trim())
            .filter(Boolean))]
        : []
    }))
}

function sceneShortcuts (scene) {
  return normalizeShortcuts(scene?.shortcuts)
}

function sceneAppExclusions (scene) {
  return normalizeAppExclusions(scene?.appExclusions)
}

function normalizeScene (scene = {}) {
  return {
    id: typeof scene.id === 'string' ? scene.id : '',
    name: typeof scene.name === 'string' && scene.name.trim()
      ? scene.name.trim()
      : 'Untitled scene',
    appExclusions: sceneAppExclusions(scene),
    shortcuts: sceneShortcuts(scene),
    createdAt: typeof scene.createdAt === 'string' ? scene.createdAt : null,
    updatedAt: typeof scene.updatedAt === 'string' ? scene.updatedAt : null
  }
}

function shortcutSettings (shortcuts) {
  return {
    get: key => shortcuts[key]
  }
}

function findShortcutConflicts (shortcuts) {
  const entries = []
  for (const key of shortcutSettingKeys) {
    const shortcut = normalizeShortcut(shortcuts[key])
    if (shortcut) entries.push({ name: key, shortcut })
  }
  for (const { duration, shortcut } of normalizePauseDurations(shortcuts.pauseBreaksDurations)) {
    if (shortcut) entries.push({ name: `pauseBreaksDurations:${duration}`, shortcut })
  }

  const byShortcut = new Map()
  for (const entry of entries) {
    const list = byShortcut.get(entry.shortcut) || []
    list.push(entry.name)
    byShortcut.set(entry.shortcut, list)
  }

  return [...byShortcut.entries()]
    .filter(([, names]) => names.length > 1)
    .map(([shortcut, names]) => ({ shortcut, names }))
}

function findMatchingProcess (runningProcesses, command) {
  return runningProcesses.find(process =>
    (process?.cmd && process.cmd.includes(command)) ||
    (process?.name && process.name.includes(command))
  )
}

function evaluateAppExclusions (rules, runningProcesses = []) {
  const activeRules = normalizeAppExclusions(rules).filter(rule => rule.active)

  const matches = activeRules.map((rule, index) => {
    const matchedCommands = rule.commands
      .map(command => ({ command, process: findMatchingProcess(runningProcesses, command) }))
      .filter(match => match.process)

    return {
      index,
      rule: rule.rule,
      commands: rule.commands,
      matchedCommands: matchedCommands.map(match => ({
        command: match.command,
        name: match.process.name,
        cmd: match.process.cmd
      })),
      matched: matchedCommands.length > 0
    }
  })

  const pauseMatches = matches.filter(match => match.rule === 'pause')
  const resumeMatches = matches.filter(match => match.rule === 'resume')
  const matchedPause = pauseMatches.some(match => match.matched)
  const matchedResume = resumeMatches.some(match => match.matched)
  const hasPauseRules = pauseMatches.length > 0
  const hasResumeRules = resumeMatches.length > 0
  const anyRuleMatched = matches.some(match => match.matched)

  let shouldPause = false
  let reason = 'no-active-rules'
  let decidingRule = null

  if (hasPauseRules && matchedPause) {
    shouldPause = true
    reason = 'pause-rule-matched'
    decidingRule = 'pause'
  } else if (hasResumeRules && !matchedResume) {
    shouldPause = true
    reason = 'resume-rule-not-matched'
    decidingRule = 'resume'
  } else if (anyRuleMatched) {
    reason = hasResumeRules ? 'resume-rule-matched' : 'pause-rule-not-matched'
    decidingRule = hasResumeRules ? 'resume' : 'pause'
  }

  const conflict = hasPauseRules && hasResumeRules
  const conflictActive = hasPauseRules && hasResumeRules && matchedPause && matchedResume

  return {
    activeRules,
    matches,
    hasPauseRules,
    hasResumeRules,
    matchedPause,
    matchedResume,
    anyRuleMatched,
    shouldPause,
    reason,
    decidingRule,
    conflict,
    conflictActive,
    isOnAppExclusion: anyRuleMatched
  }
}

function previewScene (scene, runningProcesses = []) {
  const normalized = normalizeScene(scene)
  const evaluation = evaluateAppExclusions(normalized.appExclusions, runningProcesses)
  const shortcutConflicts = findShortcutConflicts(normalized.shortcuts)

  return {
    scene: normalized,
    evaluation,
    shortcutConflicts,
    warnings: [
      ...(evaluation.conflict
        ? [{
            code: evaluation.conflictActive ? 'pause-resume-match-conflict' : 'pause-resume-rules',
            pauseRules: evaluation.matches
              .filter(match => match.rule === 'pause')
              .map(match => match.index),
            resumeRules: evaluation.matches
              .filter(match => match.rule === 'resume')
              .map(match => match.index)
          }]
        : []),
      ...shortcutConflicts.map(conflict => ({
        code: 'duplicate-shortcut',
        shortcut: conflict.shortcut,
        names: conflict.names
      }))
    ]
  }
}

export {
  clone,
  evaluateAppExclusions,
  findShortcutConflicts,
  normalizeAppExclusions,
  normalizeScene,
  normalizeShortcuts,
  previewScene,
  sceneAppExclusions,
  sceneShortcuts,
  shortcutSettingKeys,
  shortcutSettings,
  workSceneShortcutKeys
}
