const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

// Load environment variables from .env
require('dotenv').config();

// Read the server file and inject PORT from .env
const serverCode = fs.readFileSync(path.join(__dirname, 'server', 'index.js'), 'utf8');
const modifiedServerCode = serverCode.replace(/const port = 5600;/, `const port = process.env.PORT || 5600;`);

// Write modified server code to a temporary file
const tempServerPath = path.join(__dirname, 'server', 'temp-index.js');
fs.writeFileSync(tempServerPath, modifiedServerCode);

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    }
  });

  // Start the server on a random free port
  const { exec } = require('child_process');
  const serverProcess = exec(
    'PORT=0 node ' + tempServerPath,
    { cwd: path.join(__dirname, 'server') }
  );

  let serverUrl = null;
  serverProcess.stdout.on('data', (data) => {
    const match = data.toString().match(/http:\/\/localhost:(\d+)/);
    if (match && !serverUrl) {
      serverUrl = `http://localhost:${match[1]}`;
      win.loadURL(serverUrl);
    }
  });

  serverProcess.on('exit', (code) => {
    if (code !== 0) {
      console.error(`Server process exited with code ${code}`);
    }
  });

  win.on('closed', () => {
    serverProcess.kill();
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});