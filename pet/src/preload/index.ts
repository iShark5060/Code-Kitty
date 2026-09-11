import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { CalibrationFile, KittyAPI, RemoteMessage, ScreenRect } from "../shared/ipc";

const api: KittyAPI = {
  onSetInteractive: (cb) => {
    const handler = (_e: IpcRendererEvent, active: boolean) => cb(active);
    ipcRenderer.on("kitty:setInteractive", handler);
    return () => ipcRenderer.off("kitty:setInteractive", handler);
  },
  onSetCalibration: (cb) => {
    const handler = (_e: IpcRendererEvent, visible: boolean) => cb(visible);
    ipcRenderer.on("kitty:setCalibration", handler);
    return () => ipcRenderer.off("kitty:setCalibration", handler);
  },
  onCursorAttach: (cb) => {
    const handler = (_e: IpcRendererEvent, bounds: ScreenRect | null) => cb(bounds);
    ipcRenderer.on("kitty:cursorAttach", handler);
    return () => ipcRenderer.off("kitty:cursorAttach", handler);
  },
  onRemoteMessage: (cb) => {
    const handler = (_e: IpcRendererEvent, msg: RemoteMessage) => cb(msg);
    ipcRenderer.on("kitty:remote", handler);
    return () => ipcRenderer.off("kitty:remote", handler);
  },
  getDisplayBounds: () => ipcRenderer.invoke("kitty:getDisplayBounds") as Promise<ScreenRect>,
  loadCalibration: () =>
    ipcRenderer.invoke("kitty:loadCalibration") as Promise<CalibrationFile | null>,
  saveCalibration: (data: CalibrationFile) => ipcRenderer.invoke("kitty:saveCalibration", data),
  setCalibrationOpen: (open: boolean) =>
    ipcRenderer.invoke("kitty:setCalibrationOpen", open) as Promise<void>,
  onCalibrationUpdated: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("kitty:calibrationUpdated", handler);
    return () => ipcRenderer.off("kitty:calibrationUpdated", handler);
  },
};

contextBridge.exposeInMainWorld("kitty", api);
