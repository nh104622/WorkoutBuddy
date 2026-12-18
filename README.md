# Workout Buddy

Workout Buddy is a mobile-first fitness app designed around adaptive workouts, split planning, and progression tracking. The current MVP focuses on a clean, offline-friendly structure using Expo + React Native + TypeScript, with the domain logic separated from the UI so it stays testable and extensible.

## Stack

- React Native + Expo + TypeScript
- Expo Router for navigation
- Vitest for unit tests
- Local-first domain logic for workout planning

## App experience

The mobile app groups daily check-ins, workouts, nutrition, and progress into four bottom tabs. Profile, routine, account, theme, and language preferences are kept outside the main navigation. New users can create an account or continue offline, choose a starting routine, and optionally set exercise targets; setup can be skipped. The interface follows the device's light/dark appearance by default and currently supports English and Spanish, with an in-app override for both.

Routine days and exercises can be expanded to edit their targets; use a day's edit icon to jump straight to its exercises. Exercise, set, and rep selectors open as scrollable menus over the page. Sets and reps selectors offer 1–8 sets and 1–30 reps; existing saved values outside those ranges remain unchanged unless replaced. Workout logging supports multiple exercises, with collapsed cards showing their targets. The home screen summarizes training days toward the routine goal, sessions, and lifted volume for the current Monday-to-Sunday week. Progress includes four weeks of session counts and lifted volume (sets × reps × weight, excluding cardio), plus each exercise's latest, best, and change from its first logged weight. Meals can be logged and reviewed for a selected date using the calendar.

## Why this architecture

1. Mobile-first UX: the app is designed for quick workout logging and routine planning on a phone.
2. Offline-first: workout, nutrition, profile, routine, weight, and measurement data is stored on the device with AsyncStorage.
3. Testable domain: the recommendation engine and progress calculations are kept independent from the view layer.
4. A small ASP.NET Core API provides the online layer while the app remains usable offline.

## Backend status

WorkoutBuddy uses an ASP.NET Core API with SQL Server for optional accounts and cross-device data sync. Workouts, nutrition, measurements, profile, and routine remain cached on the device so logging and recommendations continue offline. Changes sync when saved; transient network and server errors are retried with backoff while the app is running and on app foreground. Sync can also be triggered manually from Account & sync. Authentication tokens are stored with Expo SecureStore. The exercise catalog is bundled locally and does not require network access.

### Run the backend locally

Prerequisites: .NET 10 SDK and SQL Server (LocalDB, Developer Edition, or a hosted SQL Server/Azure SQL instance). Docker is optional; it is one way to run SQL Server locally, not a requirement for the API or app.

1. Configure the API database connection string and JWT signing key as .NET user secrets (never commit these values):

   ```powershell
   dotnet user-secrets init --project backend\WorkoutBuddy.Api
   dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=(localdb)\MSSQLLocalDB;Database=WorkoutBuddy;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True" --project backend\WorkoutBuddy.Api
   dotnet user-secrets set "Jwt:SigningKey" "<generate-a-random-secret-at-least-32-bytes>" --project backend\WorkoutBuddy.Api
   ```

   For hosted SQL Server, replace the LocalDB connection string with the provider's connection string. Use environment variables or a secret manager in production.
2. Apply the EF Core schema and start the API:

   ```powershell
   dotnet tool restore
   dotnet ef database update --project backend\WorkoutBuddy.Api
   dotnet run --project backend\WorkoutBuddy.Api
   ```

3. Copy [.env.example](./.env.example) to `.env` and set `EXPO_PUBLIC_API_URL`. Use `http://localhost:5268` for iOS Simulator; Android Emulator uses `http://10.0.2.2:5268`. A physical phone must use the development computer's LAN IP and be on the same network.
4. Restart Expo. Register/sign in from Account & sync. The API health endpoint is `GET /health`.

The API uses ASP.NET Core Identity for password hashing and account management, short-lived signed access tokens, and rotating, revocable refresh tokens. SQL Server stores Identity accounts, refresh sessions, and per-user sync snapshots. Do not expose the API over plain HTTP outside local development; use HTTPS and secret-manager configuration when hosting it.

Email confirmation and password-reset email delivery are not wired up yet. Add an email provider and recovery flow before treating self-service accounts as production-ready.

The API has a password-confirmed account deletion endpoint that deletes the account, its synced fitness data, and refresh sessions. Existing access tokens are rejected once the account is deleted. This endpoint is not yet connected to an in-app deletion flow or a web deletion-request page. Those flows must handle device-local cleanup and interrupted requests before release. Unscoped legacy data with unknown ownership must not be deleted automatically.

The planned in-app flow will always delete the account and synced server data and let the user choose whether to keep or remove that account's data on the current device. A separate, clearly warned action will erase all app data on the current device, including unscoped legacy data and data belonging to other accounts. Neither action can remotely erase data already stored on another device. These choices are not implemented yet.

To run the account deletion integration test, start the API against a disposable local SQL database and run `node --test backend\WorkoutBuddy.Api\account-deletion.integration.mjs` with `WORKOUTBUDDY_TEST_API_URL` set to the local API URL. The test creates and deletes accounts; never point it at a database containing real data. GitHub Actions also runs the mobile checks and publishes a short-lived API build artifact, but does not currently run this database-dependent test or deploy anything.

Sync merges activity records by ID so entries created offline on multiple devices are retained. Profile and routine use last-write-wins timestamps. The current app has no delete/edit flows for logged activity; add tombstones before implementing deletions so they can sync safely.

Activity sync uploads batches of at most 100 records and downloads revision-checked pages. A failed transfer leaves local data intact and retries from the beginning; batches merge by ID, making retries safe. The server still enforces a 5 MB request limit, and the app reports an error if an individual record, profile, or program cannot fit in its conservative 500 KB batch budget. Update the server before deploying an app that uses batched sync; the original endpoint remains available to older apps with its previous limits. Data removed by older app versions' local history caps cannot be recovered by this change. The server currently stores and processes a full snapshot on each batch, so very large histories may require a database-backed incremental sync design.

## Preparing for app stores

Expo Build can build and sign Android and iOS apps in the cloud from Windows; a Mac is not required for building or submitting. The profiles in [eas.json](./eas.json) provide development, internal preview, and production builds. Before using them:

1. Choose a permanent app identifier under a domain you control and set both `expo.android.package` and `expo.ios.bundleIdentifier` in [app.json](./app.json). The current Android identifier is a placeholder and iOS has no identifier yet. Do not publish under the placeholder.
2. Link this repository to the correct Expo account/project with `npx eas-cli@latest init`. Set the public HTTPS API endpoint as `EXPO_PUBLIC_API_URL` in the matching Expo environment (`development`, `preview`, or `production`). This value is bundled into the app and is not a secret. Do not put database credentials, signing keys, or other secrets in `EXPO_PUBLIC_` variables.
3. Configure store accounts and signing credentials. Android requires a Google Play developer account; iOS requires Apple Developer Program membership and App Store Connect access. Expo can manage signing credentials. Build with `npx eas-cli@latest build --platform all --profile production`; use the preview profile for internal testing. See [Expo Build setup](https://docs.expo.dev/build/setup/) and [store submission](https://docs.expo.dev/deploy/submit-to-app-stores/).
4. Test real Android and iOS devices, including offline use, sync, account changes, and upgrades. Store builds are not automatically published: complete store listings, privacy disclosures, review, and release steps in the respective consoles. Android submission can use Expo Submit after creating the app in Play Console and configuring a Google service account. Personal Play developer accounts created after November 13, 2023 must complete a closed test with at least 12 testers opted in continuously for 14 days before applying for production access.

The recommended hosting path is Azure App Service for the ASP.NET Core API and Azure SQL Database for account and sync data. Both require an Azure subscription, chosen region and paid resource configuration; neither is provisioned by this repository. Configure HTTPS, secrets outside source control, restricted database access, backups and restore testing, monitoring, alerts, and a deliberate migration process before production. A phone stores its own local data; signed-in sync copies data to the hosted database. A missing API URL leaves the app in offline-only mode, not a connected production configuration.

For staging, select East US and estimate the combined App Service, Azure SQL, networking, email, monitoring, and backup charges against the under-$25/month target before provisioning; the target is not a spending cap. The API's required configuration is `ConnectionStrings__DefaultConnection` and `Jwt__SigningKey`, supplied as protected server settings or secret references, not mobile build variables. Apply EF migrations deliberately against the intended database before deploying the matching API version; do not run migrations against production from an unverified development environment. The `workoutbuddy-api` GitHub Actions artifact contains published API binaries, not a deployment. App Service must have the .NET 10 runtime and use HTTPS, and the staging URL should be tested separately before a production Expo build.

**Release blockers:** complete and verify account deletion (including an in-app flow, local cleanup, and a web deletion-request option for Google Play), password recovery and email verification. Provide a real privacy policy, support contact, accurate Apple privacy and Google Data safety/health disclosures, and production-ready icons and store screenshots. Review retention, backup deletion, access controls, and applicable health-data obligations with the operator before collecting real user data. The existing app icon is a placeholder. Do not publish until these are addressed and a production security and recovery review is complete.

## Exercise catalog

WorkoutBuddy bundles the [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) for offline exercise search and workout suggestions. The bundled snapshot contains 876 exercise records (dataset revision `f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5`) with target muscles, equipment, difficulty, and instructions. The dataset is released under the [Unlicense](./src/data/UNLICENSE.md). Images are not bundled. WorkoutBuddy selects exercises from this catalog locally; it does not fetch recommendations from a remote service.

## MVP goals

- Plan a weekly split and get workout recommendations based on completed sessions.
- Search the bundled exercise catalog and log workouts, nutrition, weight, and measurements offline.
- Track progression and keep profile and routine data on-device.
- Optionally sign in to the WorkoutBuddy API and sync tracked data across devices.
- Keep domain logic modular and testable independently from the UI.

## Project structure

```text
workoutbuddy/
├── src/
│   ├── app/
│   │   ├── _layout.tsx
│   │   ├── account.tsx
│   │   ├── exercises.tsx
│   │   └── index.tsx
│   ├── lib/
│   │   ├── fitness-data.ts
│   │   ├── api-client.ts
│   │   ├── storage.ts
│   │   └── sync-service.ts
│   ├── domain/
│   │   ├── exercises.ts
│   │   ├── workout.ts
│   │   └── workout.test.ts
│   └── data/
│       ├── exercises.json
│       └── UNLICENSE.md
├── backend/
│   └── WorkoutBuddy.Api/
│       ├── Data/
│       ├── Migrations/
│       ├── Models/
│       ├── Services/
│       ├── Program.cs
│       └── WorkoutBuddy.Api.csproj
├── App.tsx
├── app.json
├── dotnet-tools.json
├── package.json
├── README.md
└── tsconfig.json
```

## Run locally

```bash
npm install
npm test
npm run typecheck
npm start
```

### Run on an Android emulator

This project uses Expo SDK 57, so it needs a matching development build rather than the installed Expo Go app.

Build and install the development app the first time:

```bash
npx expo run:android --device Pixel_8
```

For subsequent runs, start Metro in development-client mode and press `a` to open the emulator:

```bash
npx expo start --dev-client --lan
```

If port 8081 is already in use, start Metro on another port, for example `npx expo start --dev-client --lan --port 8082`.

## Potential next steps

- Add deletion tombstones and explicit conflict resolution before supporting edit/delete operations on synced records.
- Add password reset with an email delivery provider.
- Consider fetching new exercise catalog revisions in the background while keeping the bundled catalog as the offline fallback.
