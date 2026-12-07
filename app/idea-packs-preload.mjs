import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('ideaPacks', {
  list: () => ipcRenderer.invoke('idea-packs-list'),
  pickFolder: () => ipcRenderer.invoke('idea-packs-pick-folder'),
  preview: (sourcePath) => ipcRenderer.invoke('idea-packs-preview', sourcePath),
  importPack: (sourcePath) => ipcRenderer.invoke('idea-packs-import', sourcePath),
  setEnabled: (id, enabled) => ipcRenderer.invoke('idea-packs-set-enabled', id, enabled),
  remove: (id) => ipcRenderer.invoke('idea-packs-remove', id)
})
