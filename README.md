# BLITZ KARTZ — 3D Kart Battle Arena

A fast, colorful, low-poly 3D kart battle arena web game inspired by Smash Karts, built with **HTML5, CSS3, ES Modules, Three.js, Firebase (Auth + Firestore + Realtime Database), and Vite**. Designed from the ground up for locked 60 FPS performance on **iPad, mobile Safari/Chrome**, and **desktop browsers**, with **zero external asset dependencies** for offline/solo play.

## Features
- **Multi-Elevation Battle Arena**: Enclosed `128 × 128` arena with beveled corner walls, striped guardrails, a central elevated battle plaza with 4 boost-pad ramps, 4 corner overpass bridges (drive over *or* under!), 4 outer launch ramps, solid ramp wedge sides/backs, cover blocks, destructible crates, and 12 glowing respawning Mystery Item Boxes.
- **Accurate Ramp / Slope Collision Physics**: Ground karts and AI bots can only climb a ramp or elevated platform when the surface height difference is `<= 0.65` units (or when falling onto it from above). Hitting the tall side or back of a ramp bounces the kart back horizontally like a solid wall — zero snapping upward!
- **Google Sign-In & Cloud Save (Firebase Auth + Firestore)**: Sign in with Google to save your Driver Nickname, Kart Color, Topper/Hat, Total KOs, Total Matches, Wins, and XP / Level progression across devices. Includes seamless **Guest Mode** fallback for offline play without configuring Firebase.
- **Real-Time Online Multiplayer (Firebase Realtime Database)**: Switch to the **MULTIPLAYER** tab to **Create Room** (generates a 4-letter code like `KART`) or **Join Room** with a friend's code. Features a pre-match lobby, host theme & AI-fill toggles, smooth client-side interpolation for remote karts & projectiles, synced Mystery Boxes, host-synced 3-minute timer/kill feed, automatic host migration, and `onDisconnect()` cleanup so ghost karts are removed immediately.
- **Two Selectable Arena Themes**: **Sunny Stadium** and **Neon Rooftop**.
- **6 Distinct Weapons & Power-Ups** (with slot-machine roulette HUD animation): Homing Rockets (with 2D lock-on diamond reticle), Triple-Shot Spread Cannon, Rapid-Fire Machine Gun, Drop-Behind Proximity Mines, Mega Invincibility Shield, and Nitro Speed Boost.
- **3-Minute Combat Loop**: Floating health bars with **LVL badges**, red hit flash, cartoonish KO explosions, 3s respawn with 2s invulnerability, kill feed, streak banners, `Tab` / Pause scoreboard, 3D **Podium** with confetti + **XP / Level Up** rewards, and instant **Play Again**.
- **Touch-First & Desktop Controls**:
  - **iPad / Phone**: Bottom-left virtual thumbstick + bottom-right **FIRE**, **DRIFT**, and **BOOST** buttons. Safe-area aware, landscape prompt, pinch-zoom & selection disabled.
  - **Desktop**: `WASD` / `Arrows` drive · `Shift` Drift/Hop · `Space` / `E` Fire · `F` / `X` Dash Boost · `Tab` Scoreboard · `Esc` / `P` Pause · `M` Mute.

## Project Structure
```text
smash-arena-karts/
├── index.html          # App shell, HUD, lobby, touch controls, importmap (stripped by Vite)
├── package.json        # Vite + Three.js + Firebase v10 dependencies
├── vite.config.js      # Relative base './' + importmap stripper for static deploys
├── manifest.json       # PWA landscape fullscreen manifest
├── serve.ps1           # Zero-dependency Windows HTTP server for instant local/LAN play
├── vendor/
│   └── three.module.min.js   # Vendored Three.js r170 for Node-less local serving
├── styles/
│   └── app.css         # Responsive arcade UI for phone, iPad, and desktop
└── src/
    ├── config.js       # Physics (incl. STEP_UP_MAX), XP/Level math, colors, hats, themes, weapons
    ├── firebase.js     # Firebase v10 config & lazy initializer (edit keys here!)
    ├── auth.js         # Google Sign-In + Firestore cloud profile sync + Guest fallback
    ├── multiplayer.js  # Realtime Database room codes, interpolation feed, onDisconnect cleanup
    ├── state.js        # Game state, localStorage profile, match XP rewards
    ├── arena.js        # Multi-elevation arena, solid ramp wedges, collision & step-up math
    ├── kart.js         # Stylized 3D karts, substepped physics, remote interpolation
    ├── weapons.js      # Pooled rockets, spread, minigun, mines, shield, nitro, remote shots
    ├── ai.js           # Waypoint graph, item hunting, mine & tall-ramp-side avoidance
    ├── particles.js    # InstancedMesh pooled particle system + shockwave rings
    ├── audio.js        # Web Audio API engine hum, drift screech, and SFX synthesizer
    ├── input.js        # Multi-touch thumbstick + action buttons + keyboard input
    ├── ui.js           # Garage, account bar, MP tabs, lobby, HUD, minimap, podium
    └── main.js         # Renderer, cameras, match loop, ?selftest=1 physics test runner
```

---

## Setting Up Firebase (Google Sign-In, Cloud Save & Multiplayer)

The game works **immediately in Solo Guest Mode** even without Firebase configured. To enable **Google Sign-In**, **Firestore Cloud Saves**, and **Online Multiplayer Room Codes**:

1. Create a free project at [console.firebase.google.com](https://console.firebase.google.com/).
2. Register a **Web App** (`</>` icon) in Project Settings and copy your `firebaseConfig` object.
3. Open **[`src/firebase.js`](src/firebase.js)** and replace the placeholder values (`YOUR_FIREBASE_API_KEY`, `YOUR_PROJECT_ID`, `databaseURL`, etc.) with your real Firebase keys.
4. **Enable Google Sign-In**:
   - In Firebase Console → **Authentication → Sign-in method**, enable **Google**.
   - Under **Authentication → Settings → Authorized domains**, add your deployed domain (e.g. `your-app.netlify.app`, `your-app.vercel.app`, or `<user>.github.io`). `localhost` is authorized by default.
5. **Enable Cloud Firestore** (for player profiles & XP saves):
   - Go to **Build → Firestore Database → Create database**.
   - Set **Rules** to restrict each user to their own profile document:
     ```js
     rules_version = '2';
     service cloud.firestore {
       match /databases/{database}/documents {
         match /users/{userId} {
           allow read, write: if request.auth != null && request.auth.uid == userId;
         }
       }
     }
     ```
6. **Enable Firebase Realtime Database** (for real-time 4-letter Room Codes):
   - Go to **Build → Realtime Database → Create database**, and copy the `databaseURL` into `src/firebase.js`.
   - For quick testing with friends (guest or signed-in), use:
     ```json
     {
       "rules": {
         "rooms": {
           "$roomCode": {
             ".read": true,
             ".write": true
           }
         }
       }
     }
     ```
   - *(Tip: for stricter production security, require `auth != null` or enable Anonymous Auth for guests.)*

---

## Running Locally

### Option A: With Node.js / Vite (Recommended for Development & Builds)
```bash
npm install
npm run dev      # Starts Vite dev server on your LAN (--host) for phone/iPad testing
npm run build    # Outputs production static bundle into dist/
npm run preview  # Previews the production build
```

### Option B: Instant Play on Windows (No Node.js Required)
```powershell
# Localhost only:
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 5175

# LAN mode (play on iPad/iPhone connected to the same Wi-Fi):
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 5175 -BindAll
```
Then open `http://localhost:5175/` (or `http://<your-pc-ip>:5175/` from your mobile device).

### Automated Physics Self-Test
Open `http://localhost:5175/?selftest=1` to run the built-in ramp collision & progression verification suite (tall ramp side block, tall ramp back block, low ramp front climb to `y = 3.2`, falling onto ramp from above, AI bot tall-ramp-side block, and XP/level math).

---

## Deploying to Static Hosting
- **GitHub Pages**: Push to GitHub → **Settings → Pages** → deploy `dist/` via GitHub Actions or `gh-pages`. (`vite.config.js` already uses `base: './'`.)
- **Vercel**: Import the repo at [vercel.com](https://vercel.com) → auto-detects **Vite** (`npm run build` / `dist`) → **Deploy**.
- **Netlify**: Import the repo at [netlify.com](https://netlify.com) → Build command: `npm run build`, Publish directory: `dist` → **Deploy site**.
