const { app, BrowserWindow, shell } = require('electron')
const path = require('node:path')

const devServerUrl = process.env.KODAPLAY_DEV_SERVER_URL

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 780,
    minWidth: 980,
    minHeight: 640,
    title: 'KodaPlay',
    backgroundColor: '#111315',
    icon: path.join(__dirname, '..', 'public', 'favicon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.removeMenu()

  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (devServerUrl) {
    window.loadURL(devServerUrl)
    return
  }

  window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
