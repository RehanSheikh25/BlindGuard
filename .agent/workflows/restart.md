---
description: How to restart the BlindGuard development environment
---

To restart your project after closing everything, follow these steps:

### 1. Start the Backend Server
Open a terminal in `C:\Users\patel\.gemini\antigravity\scratch\BlindGuard\backend` and run:
```powershell
npm.cmd start
```
*This starts the Node.js server and the Socket.IO engine.*

### 2. Start the Frontend (Expo)
Open a second terminal in `C:\Users\patel\.gemini\antigravity\scratch\BlindGuard\frontend` and run:
```powershell
$env:EXPO_PACKAGER_PROXY_URL="http://192.168.0.100:8081"; npx.cmd expo start -c --host lan
```
*Note: Make sure your PC is still on `192.168.0.100`. If your IP changes, you will need to update this command and the `API_BASE_URL` in `api.js`.*

### 3. Open Expo Go
Scan the QR code on your mobile phone to load the app.

### 4. Resuming with me (Antigravity)
Simply tell me: **"I'm back, let's continue with BlindGuard."** I will automatically read my previous logs and artifacts to remember exactly where we left off!
