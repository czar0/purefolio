<p align="center"><img src="docs/logo.png" width="120" alt="Purefolio logo" /></p>

<h1 align="center">Purefolio</h1>
<p align="center"><b>A private, local-first portfolio tracker.</b><br/>Crypto, stocks, ETFs and cash — private, local-first, no account.</p>

---

## Why Purefolio

Purefolio brings together crypto, stock and ETF tracking while keeping **your data on your devices**.

- **No sign-up, ever.** No email, phone or password.
- **Local-first.** Everything lives in your browser's IndexedDB.
- **Device sync like WhatsApp Web.** Pair a phone and a laptop by scanning a QR code; data syncs peer-to-peer (WebRTC) whenever both are online.

## Features

| Area                | What you get                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Portfolios          | Multiple portfolios, overview, sort/filter/search, totals in EUR, USD, BTC or ETH           |
| Transactions        | Buy, sell, transfer (From/To), deposit, withdraw, dividend, split, with colour-coded tags   |
| Holdings            | Average-cost method, realised/unrealised P&L, avg buy/sell price, negative-balance warnings |
| Cash                | Available cash from fiat deposits minus withdrawals, optionally added to the total          |
| Charts              | 1D → 5Y periods shared across portfolio and asset pages                                     |
| Asset details       | Market data, news, asset & team info, analysis cards, TokenInsight analyst ratings          |
| Markets & Following | Search any ticker, watchlist                                                                |
| Import              | Excel/CSV portfolio exports, with safe re-import that repairs instead of duplicating        |
| Themes              | Light, dark or system                                                                       |

## Data sources

- **Yahoo Finance** — default for crypto, stocks, ETFs and FX.
- **CoinGecko** — optional crypto feed (`COINGECKO_API_KEY`, Demo or Pro), selectable in Settings.
- **TokenInsight** ratings — fetched via **Firecrawl**, cached for 6 hours.

## Architecture

```mermaid
flowchart TB
    subgraph A["Device A"]
        direction LR
        UIA["React UI"] <--> DexieA["Dexie (IndexedDB)"]
    end

    subgraph B["Device B"]
        direction LR
        DexieB["Dexie (IndexedDB)"] <--> UIB["React UI"]
    end

    DexieA <-->|"WebRTC<br/>QR pairing · Last-write-wins merge"| DexieB

    DexieA --> SF["Server Functions<br/>(Prices · Charts · News · Ratings)"]

    SF --> APIs["Yahoo · CoinGecko · Firecrawl"]

    style A fill:#e8f0fe,stroke:#4285f4,color:#1a1a1a
    style B fill:#e8f0fe,stroke:#4285f4,color:#1a1a1a
    style SF fill:#e8f5e9,stroke:#34a853,color:#1a1a1a
    style APIs fill:#fff3e0,stroke:#fb8c00,color:#1a1a1a
```

Stack: TanStack Start, React 19, TypeScript, Tailwind CSS v4, Dexie, PeerJS.

## Repository layout

```text
purefolio/
├── android/                 Capacitor Android project (Gradle source/config)
├── docs/                    Project documentation and logo artwork
├── ios/                      Capacitor iOS project (Xcode source/config)
├── native/                   Generated mobile web assets (ignored except index.html)
├── public/                   Web app icons and install manifest
├── scripts/                  Mobile and desktop preparation scripts
├── src/
│   ├── assets/               Source artwork
│   ├── components/           React UI components
│   ├── hooks/                React hooks
│   ├── lib/                  Database, market, portfolio and sync logic
│   ├── routes/               TanStack route screens
│   └── test/                 Vitest tests and fixtures
├── src-tauri/                Tauri desktop shell (Rust source/config)
├── .env.example              Blank optional server-key template
├── Dockerfile                Self-hosted server image
├── docker-compose.yml        Local container setup
└── package.json              Scripts and JavaScript dependencies
```

Build output and local state such as `node_modules/`, `.output/`, `dist/`,
`native/www/`, Android Gradle output and `src-tauri/target/` are generated and
ignored. Android, iOS and Tauri source projects are kept in the repository so
the native apps can be built from a checkout.

## Run it

### Tool versions

Purefolio uses [mise](https://mise.jdx.dev/) to select Node.js, Bun, Rust and Java for local development and native builds. Install mise with your OS package manager, then run `mise install` in the repository root. Enter the directory through a mise-enabled shell (or run commands with `mise exec -- ...`) so the pinned tools are on `PATH`.

The iOS and Android SDKs and native platform build prerequisites still need to be installed through Xcode, Android Studio or your OS package manager, as described below.

### Locally

```sh
bun install
bun run dev        # http://localhost:8080
bun run test
```

### Release

Run the **Release** workflow from GitHub Actions. Choose a patch, minor or major bump, or select custom and enter a version. The workflow updates and commits all app version files, creates the matching `vX.Y.Z` tag, builds the release, and publishes it.

### Docker (laptop, home server, NAS)

```sh
cp .env.example .env    # optional keys; leave blank for Yahoo prices
bun run docker:up:build   # http://localhost:3000
bun run docker:logs       # follow logs
bun run docker:down       # stop the container
```

Other commands: `bun run docker:build`, `bun run docker:build:no-cache`, and `bun run docker:up`.

Requires Docker Desktop or Docker Engine with the Compose plugin. Builds write to `.output`, not `dist`; the image runs the generated server configuration explicitly. Secret files, including `.env`, are excluded from the image build context; Compose passes values from `.env` only at runtime. Optional keys: `COINGECKO_API_KEY` and `FIRECRAWL_API_KEY` (enables TokenInsight ratings).

For a clean rebuild, run `bun run docker:build:no-cache` followed by `bun run docker:up`. Port 3000 must be available.

### Phone & tablet (today)

Open the app in Safari (iOS) or Chrome (Android) and choose **Add to Home Screen**. Purefolio launches full-screen with its own icon.

## One codebase, every platform

**Desktop and mobile run locally, without a hosted service.** Capacitor bundles the compiled app into each native package. Portfolio data remains in each device's WebView IndexedDB. No Purefolio server or `PUREFOLIO_URL` is needed. Internet is needed for fresh prices, news and peer discovery; TokenInsight ratings use saved data on mobile (Ethereum only).

### iOS & Android (Capacitor)

Run `mise install` and Android Studio. From the project root, run `bun install`. `bun run native:icons` regenerates Android and iOS launcher/splash artwork from `src-tauri/icons/icon.png`. `mobile:prepare` builds the app, copies its static files into `native/www` and runs `cap sync` to update the Android project. Native HTTP allows direct Yahoo Finance and CoinGecko requests without a Purefolio server.

#### 2. Android: installable APK

Install Android Studio and, in its setup wizard, install the Android SDK and Android SDK Platform Tools. The project uses JDK 25 for local and release builds; in Android Studio, use the bundled JDK if it is version 25 or newer.

##### Run Purefolio in the Android emulator

1. From a terminal at the Purefolio project root, install dependencies and prepare the Android app:

   ```sh
   bun install
   bun run mobile:prepare
   ```

   Run `mobile:prepare` again whenever you change the web app and want those changes in the emulator. It also runs Capacitor sync.

2. Open the Android Gradle project in Android Studio. You can run `bun run mobile:android` from the project root, or choose **File → Open** and select the project's `android/` folder. Open `android/`, not the Purefolio repository root. If Android Studio asks, choose **Trust Project** and wait for Gradle sync to finish. Resolve any prompt to install a missing SDK or accept Android licenses.

3. Create an emulator if you do not already have one: open **Tools → Device Manager** (or **View → Tool Windows → Device Manager**), select **Create Device**, choose a phone profile, then choose and download a system image. Finish the wizard and start the new device with its play button.

4. In the Android Studio toolbar, select the running emulator in the device list and select the **app** run configuration. Press the green **Run ▶** button (or choose **Run → Run 'app'**). Android Studio builds, installs and launches Purefolio in the emulator. The first build may take a few minutes while Gradle downloads dependencies.

5. To see web app changes, stop the app if needed, rerun `bun run mobile:prepare` from the project root, then press **Run ▶** again in Android Studio.

If the editor reports that Android modules cannot be compiled because the project contains non-Gradle Java modules, close it and reopen the `android/` folder as described in step 2. If Gradle sync fails, check **Android Studio → Settings → Build, Execution, Deployment → Build Tools → Gradle** and set **Gradle JDK** to JDK 25, matching the version pinned in `mise.toml` and the release workflow.

For a USB-connected phone instead, enable **Developer Options → USB debugging**, connect and authorize it, then select it in the same device list and press **Run ▶**.

```sh
bun run mobile:prepare       # build standalone assets and sync Capacitor
bun run mobile:add:android   # once; skip if android/ already exists
bun run mobile:build         # alias for mobile:prepare
bun run mobile:android      # opens Android Studio
```

Wait for Gradle sync. Select an emulator or USB-connected phone with Developer Options → USB debugging enabled, then press **Run**.

To produce a test APK from the project root:

```sh
# macOS/Linux
cd android
./gradlew assembleDebug
```

```powershell
# Windows PowerShell
Set-Location android
.\gradlew.bat assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to the phone and allow installation from that source, or run `adb install -r app/build/outputs/apk/debug/app-debug.apk` from `android/` with the phone connected. Return to the project root before running Bun commands.

For distribution, Android Studio → **Build → Generate Signed App Bundle or APK** → choose **APK** for direct installation or **Android App Bundle (AAB)** for Google Play → create/select a keystore → choose **release**. Keep the keystore and passwords private and backed up; they are needed for updates. Release output is under `android/app/build/outputs/`. A debug APK is not a store release.

#### 3. iOS: simulator, iPhone and archive

Requires **macOS**, a current Xcode version compatible with Capacitor 8 (Xcode 26+), Xcode command-line tools and the iOS SDK. Launch Xcode once to accept its license/install components. Use CocoaPods if the generated iOS project requests it.

```sh
bun run mobile:prepare       # build standalone assets
bun run mobile:add:ios       # once; skip if ios/ already exists
bun run mobile:build         # rebuild assets and sync after changes
bun run mobile:ios           # opens the generated Xcode project/workspace
```

In Xcode:

1. Select the **App** target → **Signing & Capabilities** → select your Apple development team and enable automatic signing. Use a unique bundle identifier if `app.purefolio` is already registered.
2. Choose an iPhone simulator and press **Run**. For a physical iPhone, connect/trust it, enable Developer Mode and select it as the destination; development signing is required.
3. For distribution, select **Any iOS Device (arm64)** (not a simulator) → **Product → Archive**.
4. In Organizer, select the archive → **Distribute App** → **App Store Connect** for TestFlight/App Store, or the available registered-device distribution method for your account. Exporting a signed IPA and store distribution require an Apple Developer Program membership and suitable provisioning profiles.

There is no unsigned APK-style installation for iOS. Build/sign mobile releases on your own platform tools; no signed APK/IPA is supplied here.

### macOS, Windows, Linux (Tauri)

Install **Node.js 22+**, Bun, Rust via `rustup`, and [Tauri's platform prerequisites](https://v2.tauri.app/start/prerequisites/): Xcode command-line tools on macOS; MSVC C++ Build Tools and WebView2 on Windows; GTK/WebKitGTK development libraries on Linux.

```sh
bun install
bun run desktop:dev     # native window
bun run desktop:build   # installer in src-tauri/target/release/bundle/
```

Development starts Vite at `http://127.0.0.1:34179`; do not start a second server on that port. Release packaging builds the local server, copies it and the current Node executable into ignored `.output/desktop-runtime`, and bundles them. Installed Purefolio starts/stops its own server on that same loopback address; neither Docker, Bun nor an installed Node is needed by the end user. It never redirects to or looks for a static `dist/index.html`.

Build on the **target OS and CPU architecture**; the copied Node executable is platform-specific. macOS app signing/notarization and Windows signing require your own certificates. On macOS, additional bundled executables may need signing/notarization as part of distribution. These installers are not verified or signed here.

Yahoo works without keys. Optional CoinGecko/ratings keys must be supplied as environment variables to the local app process; your development `.env` is not bundled or automatically loaded by the installed app. Never embed private keys in an installer.

The local desktop origin differs from the previous app URL, so the app starts with a separate portfolio store. Keep the old app/browser data until you have imported your portfolio export or paired/synced devices; installing this version does not migrate hosted browser data automatically.

Generated `.output`, `android/`, `ios/` and `src-tauri/target/` are local build artifacts, not source deliverables; do not commit them. Native projects must be regenerated/synced when changing the URL. Builds on Docker, Android Studio and Xcode still need verification on those platforms.

## Privacy

Purefolio's server only proxies public market data. Portfolios, transactions and settings never leave your devices except over the direct, paired device link.

Native app icon, splash-screen and bundled web asset copies under `android/` and
`ios/` are generated by Capacitor and excluded by the platform `.gitignore`
files. Their canonical artwork remains in `src/assets/`, `public/` and `docs/`;
`bun run mobile:prepare` recreates the platform copies. The import workbook in
`src/test/portfolio-sample.xlsx` is a test fixture and is retained.
