declare module 'electron' {
  export const remote: {
    BrowserWindow: typeof Electron.BrowserWindow;
    getCurrentWindow(): Electron.BrowserWindow;
    dialog: Electron.Dialog;
    session: { fromPartition(name: string): Electron.Session };
  };
}
