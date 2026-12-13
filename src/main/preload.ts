import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("clock", {
  invoke: (request: unknown) => ipcRenderer.invoke("clock", request),
});
