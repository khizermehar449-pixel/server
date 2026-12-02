# Anime Auction Arena (self-hosted)

Your PC is the central server. Phones and other PCs connect to it.

## 1. Run it on your PC
1. Install Node.js 18+ from nodejs.org
2. Double-click `start.bat` (or run `npm install` then `npm start`)
3. The console prints your addresses, e.g. `http://192.168.1.20:3000`

Friends on the same Wi-Fi open that address in their phone browser.
Tip: in Chrome tap ⋮ then "Add to Home screen" to get an app icon (no APK needed).
Windows may ask to allow Node.js through the firewall: click Allow for Private networks.

## 2. Modes
- Play vs Computer: solo, no friend needed
- Host a game: share the 4-letter code; friend taps Join
- Optional Claude AI judge: set `ANTHROPIC_API_KEY` before starting
  (PowerShell: `$env:ANTHROPIC_API_KEY="sk-ant-..."; npm start`). Without it a built-in formula judges.

## 3. Build the Windows .exe
`npm install` then `npm run dist:win`. The portable .exe appears in `dist/`.
It starts the server and opens the game window; friends connect to your PC's address.

## 4. Build the Android APK
Needs Android Studio (with SDK) and JDK 17.
```
npm install
npx cap add android
npx cap sync android
npx cap open android      # Android Studio: Build > Build APK(s)
```
Install the APK on phones. On first launch it asks for the server address
(e.g. `192.168.1.20:3000`). Phones must be on the same Wi-Fi as the PC.

## Playing over the internet (not just Wi-Fi)
Forward port 3000 on your router to the PC, or use a tunnel such as Tailscale or ngrok,
then give friends that address.

## Free online hosting (Render)
1. Put this folder on GitHub. 2. On render.com: New > Web Service > connect the repo.
3. Runtime Node, Build command `npm install --omit=dev`, Start command `npm start`, instance type Free.
4. Share the https://...onrender.com address. Phones open it in the browser; the APK asks for it as a server address (type the full https:// address).
Note: free services sleep after 15 minutes idle (about 1 minute to wake) and games are kept in memory, so they reset if it restarts.
