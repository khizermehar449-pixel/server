// Electron wrapper: starts the game server and opens the game window (this becomes the .exe)
const { app, BrowserWindow } = require('electron');
const { start } = require('./server');
app.whenReady().then(() => {
  start();
  const w = new BrowserWindow({ width: 1100, height: 820, autoHideMenuBar: true, title: 'Anime Auction Arena' });
  w.loadURL('http://localhost:' + (process.env.PORT || 3000));
});
app.on('window-all-closed', () => app.quit());
