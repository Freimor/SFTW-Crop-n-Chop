const { app, BrowserWindow } = require("electron");
const { spawn } = require("child_process");
const http = require("http");
const path = require("path");

const PORT = 38471;
let server;

function standaloneDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, "standalone");
  return path.join(__dirname, "..", ".next", "standalone");
}

function waitForServer() {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get({ hostname: "127.0.0.1", port: PORT, path: "/", timeout: 1000 }, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - started > 30000) reject(new Error("Crop 'n' Chop не открылся."));
        else setTimeout(tick, 250);
      });
    };
    tick();
  });
}

function startServer() {
  const dir = standaloneDir();
  server = spawn(process.execPath, [path.join(dir, "server.js")], {
    cwd: dir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
    },
  });
  server.stdout?.on("data", (chunk) => process.stdout.write(chunk));
  server.stderr?.on("data", (chunk) => process.stderr.write(chunk));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: "Crop 'n' Chop",
    backgroundColor: "#2b2b2b",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "icon.png"),
  });
  win.loadURL(`http://127.0.0.1:${PORT}`);
}

app.whenReady().then(async () => {
  startServer();
  await waitForServer();
  createWindow();
});

app.on("window-all-closed", () => {
  if (server && !server.killed) server.kill();
  app.quit();
});
