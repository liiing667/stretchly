import HtmlTranslate from './utils/htmlTranslate.js'
import { setSameWidths } from './utils/sameWidths.js'
import './platform.js'

window.onload = async (event) => {
  document.ondragover = event =>
    event.preventDefault()

  document.ondrop = event =>
    event.preventDefault()

  const initialSettings = await window.settings.currentSettings()
  renderSettings(initialSettings, true)
  window.settings.onRenderSettings(renderSettings)

  function renderSettings (settings, attachEvents = false) {
    document.querySelectorAll('input[type="checkbox"]:not(.idea-pack-toggle)').forEach(checkbox => {
      const isNegative = checkbox.classList.contains('negative')
      checkbox.checked = isNegative ? !settings[checkbox.value] : settings[checkbox.value]
      if (attachEvents) {
        checkbox.onchange = (event) =>
          window.settings.saveSetting(checkbox.value,
            isNegative ? !checkbox.checked : checkbox.checked)
      }
    })

    document.querySelectorAll('input[type="radio"]').forEach(radio => {
      let value
      switch (radio.value) {
        case 'true':
          value = true
          break
        case 'false':
          value = false
          break
        default:
          value = radio.value
      }
      radio.checked = settings[radio.name] === value
      if (attachEvents) {
        radio.onchange = (event) => {
          window.settings.saveSetting(radio.name, value)
        }
      }
    })

    document.querySelectorAll('select').forEach(select => {
      select.value = settings[select.name]
      if (attachEvents) {
        select.onchange = (event) => {
          window.settings.saveSetting(select.name, select.value)
        }
      }
    })

    document.querySelectorAll('input[type="range"]').forEach(async range => {
      const divisor = range.dataset.divisor
      const output = range.closest('div').querySelector('output')
      range.value = settings[range.name] / divisor
      const unit = output.dataset.unit
      output.innerHTML = await window.i18next.t(`utils.${unit}`, { count: parseInt(range.value) })
      if (attachEvents) {
        range.onchange = async event => {
          output.innerHTML = await window.i18next.t(`utils.${unit}`, { count: parseInt(range.value) })
          window.settings.saveSetting(range.name, range.value * divisor)
        }
        range.oninput = async event => {
          output.innerHTML = await window.i18next.t(`utils.${unit}`, { count: parseInt(range.value) })
        }
      }
    })

    new HtmlTranslate(document).translate()
    setSameWidths()
  }

  const importButton = document.querySelector('#importIdeaPack')
  const importStatus = document.querySelector('#ideaPackImportStatus')
  const packsList = document.querySelector('#ideaPacksList')

  const showImportStatus = (message, ok) => {
    importStatus.hidden = false
    importStatus.textContent = message
    importStatus.classList.toggle('ok', ok)
    importStatus.classList.toggle('error', !ok)
  }

  const renderPacks = async () => {
    const packs = await window.ideaPacks.list()
    packsList.innerHTML = ''
    for (const pack of packs) {
      const entry = document.createElement('div')
      entry.className = 'idea-pack-entry'

      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.className = 'idea-pack-toggle'
      checkbox.id = `idea-pack-${pack.id}`
      checkbox.checked = pack.enabled
      checkbox.onchange = async () => {
        await window.ideaPacks.setEnabled(pack.id, checkbox.checked)
        await renderPacks()
      }

      const label = document.createElement('label')
      label.htmlFor = checkbox.id
      label.textContent = `${pack.name} (${pack.version})`

      const removeButton = document.createElement('button')
      removeButton.type = 'button'
      removeButton.dataset.i18next = 'advancedPreferences.removeIdeaPack'
      removeButton.onclick = async () => {
        const result = await window.ideaPacks.remove(pack.id)
        if (!result.ok) {
          showImportStatus(await window.i18next.t('advancedPreferences.ideaPackRemoveBlocked'), false)
        }
        await renderPacks()
      }

      entry.append(checkbox, label, removeButton)
      packsList.append(entry)
    }
    new HtmlTranslate(document).translate()
  }

  importButton.onclick = async () => {
    const sourcePath = await window.ideaPacks.pickFolder()
    if (!sourcePath) return
    const preview = await window.ideaPacks.preview(sourcePath)
    if (!preview.ok) {
      const message = await window.i18next.t('advancedPreferences.ideaPackInvalid')
      showImportStatus(`${message}\n${preview.errors.join('\n')}`, false)
      return
    }
    const result = await window.ideaPacks.importPack(sourcePath)
    if (!result.ok) {
      showImportStatus(result.errors.join('\n'), false)
      return
    }
    const message = await window.i18next.t('advancedPreferences.ideaPackImported', { name: result.pack.name })
    showImportStatus(message, true)
    await renderPacks()
  }

  await renderPacks()
}
