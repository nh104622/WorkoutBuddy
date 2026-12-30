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

WorkoutBuddy uses an ASP.NET Core API with SQL Server or PostgreSQL for optional accounts and cross-device data sync. Workouts, nutrition, measurements, profile, and routine remain cached on the device so logging and recommendations continue offline. Changes sync when saved; transient network and server errors are retried with backoff while the app is running and on app foreground. Sync can also be triggered manually from Account & sync. Authentication tokens are stored with Expo SecureStore. The exercise catalog is bundled locally and does not require network access.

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
   dotnet ef database update --project backend\WorkoutBuddy.Api --context WorkoutBuddyDbContext
   dotnet run --project backend\WorkoutBuddy.Api
   ```

3. Copy [.env.example](./.env.example) to `.env` and set `EXPO_PUBLIC_API_URL`. Use `http://localhost:5268` for iOS Simulator; Android Emulator uses `http://10.0.2.2:5268`. A physical phone must use the development computer's LAN IP and be on the same network.
4. Restart Expo. Register/sign in from Account & sync. The API health endpoint is `GET /health`.

For PostgreSQL, set `Database__Provider=Postgres` and use an Npgsql connection string in `ConnectionStrings__DefaultConnection` with TLS enabled for hosted databases. Apply the PostgreSQL schema with `dotnet ef database update --project backend\WorkoutBuddy.Api --context PostgresWorkoutBuddyDbContext`. PostgreSQL and SQL Server maintain separate migrations; add and test a migration for each provider when changing the model. The PostgreSQL initial migration creates a new database schema; it does not transfer existing SQL Server data.

The API uses ASP.NET Core Identity for password hashing and account management, short-lived signed access tokens, and rotating, revocable refresh tokens. The database stores Identity accounts, refresh sessions, and per-user sync snapshots. Do not expose the API over plain HTTP outside local development; use HTTPS and secret-manager configuration when hosting it.

Behind a TLS-terminating proxy, configure only verified proxy IP addresses using `ForwardedHeaders__KnownProxies__0`, `ForwardedHeaders__KnownProxies__1`, etc., or verified proxy CIDR ranges using `ForwardedHeaders__KnownNetworks__0`, etc. Forwarded headers are ignored when neither list is configured. The API accepts only one forwarded hop for the original scheme and client IP; never trust a network that permits clients to bypass the ingress proxy. Verify redirects and rate limiting on the actual host, including with spoofed headers. The in-memory rate limiter is per instance, not a distributed limit.

An alternative, unverified staging gateway mode requires `Gateway__Enabled=true`, `Gateway__TenantId`, `Gateway__Audience` (the backend application's client ID), and `Gateway__PrincipalId` (the gateway managed identity's object ID). It accepts a Microsoft Entra v2 access token in `X-WorkoutBuddy-Gateway-Token` and one client IP in `X-WorkoutBuddy-Client-IP`; it rejects all requests except the readiness health check without them. The API Management policy in [gateway-policy.xml](backend/WorkoutBuddy.Api/gateway-policy.xml) overwrites both headers and preserves the user's authorization header. Set its `gateway-backend-resource` named value to the backend application's App ID URI and configure the gateway for HTTPS. Do not combine this mode with trusted forwarded proxies. Gateway and user tokens are bearer credentials: protect the entire gateway-to-API path, prohibit token logging and tracing, and prevent unauthorized access to gateway policies. Test direct-origin access, header spoofing, replay risks, rate limits, and valid user authentication end to end before public use.

The experimental [WorkoutBuddy.Gateway](backend/WorkoutBuddy.Gateway) is an alternative Consumption-plan reverse proxy intended to run in the same Container Apps environment as an internal API. Configure `Gateway__Origin` as the API's HTTPS origin and `Gateway__Resource` as its App ID URI; assign the gateway a managed identity and configure the API to trust that identity. The backend app registration must issue v2 access tokens. The gateway relies on Container Apps ingress overwriting `X-Forwarded-Proto` and appending the actual caller as the rightmost `X-Forwarded-For` value; do not use it behind a different ingress without verifying those guarantees. Configure gateway readiness and liveness probes for `/healthz`. Its local integration test uses a mock identity endpoint and does not verify Azure identity, internal transport, rate limits, or deployed access controls. Do not expose it until these are verified end to end.

The manually triggered `Publish API container` GitHub Actions workflow builds the API's Dockerfile and pushes a commit-tagged image to GitHub Container Registry; it does not deploy the image. The build disables Docker's default provenance attestation to avoid an unlinked first-push package; the image therefore has no build provenance attestation. New packages may be private and require registry credentials for Azure to pull them. The runtime image is pinned to .NET 10.0.16; update and rebuild it when .NET security patches are released.

The manually triggered `Publish gateway container` workflow similarly publishes a commit-tagged experimental gateway image without deploying it or producing a provenance attestation.

Account creation requires email verification before sign-in. Existing unverified accounts must also verify; existing sessions are invalidated when this version is deployed, so users must sign in again after verification. The account screen and web deletion page offer verification resend and password reset. Email links open a hosted page; the token is in the URL fragment rather than the server request URL and expires after the Identity token lifetime (24 hours by default). Changing a password revokes existing sessions. A failed initial delivery may leave an unverified account; use resend rather than creating it again.

Configure a transactional SMTP provider before enabling accounts: `Email__Smtp__Host`, `Email__Smtp__Port` (default 587), `Email__Smtp__Username`, `Email__Smtp__Password`, `Email__From` and `Email__PublicUrl` (the publicly reachable HTTPS API origin). SMTP uses STARTTLS. Keep credentials in protected server settings, never in the app. Use a verified sender and test delivery and spam filtering. Microsoft's [Azure Communication Services email documentation](https://learn.microsoft.com/en-us/azure/communication-services/concepts/email/email-overview) warns that new resources cannot access retiring services after October 23, 2026; confirm availability before choosing a provider.

Identity email tokens require a durable ASP.NET Core Data Protection key ring. Set `DataProtection__KeyRingPath` to an existing absolute directory that persists across restarts and deployments and is shared by all API instances; protect and back up the directory and its keys, including encryption at rest. Losing the keys invalidates outstanding email links. Configure this and verify it on the actual host before release. Apply both `AddAccountDeletionReceipts` and `BindRefreshSessionsToSecurityStamp` migrations before deploying this version.

To encrypt a filesystem key ring, set `DataProtection__CertificatePath` to a password-protected PKCS#12 certificate containing its private key, or supply its base64 encoding as the protected `DataProtection__CertificateBase64` secret. Configure only one certificate source and supply `DataProtection__CertificatePassword` as a secret. Back up the certificate and password securely and retain them while any keys encrypted with that certificate are needed. Limit access to the key ring as well as the certificate: encryption alone does not prevent unauthorized changes to stored keys.

In Account and sync, a signed-in user can confirm account deletion with their password. Deletion removes the account, synced fitness data and refresh sessions from the server, and the user chooses whether to keep or remove that account's data on the current device. It cannot remove data on other devices or automatically delete unscoped legacy data of unknown ownership. A separate device erase action, available after signing out, removes all account-scoped and unscoped fitness data on the current device; it does not delete server data or app preferences. Both cleanup flows can resume after interruption. The API also serves `/delete-account.html` for users who cannot access the app; it must be deployed at a public HTTPS URL and verified before supplying it to Google Play.

For recoverable deletion, the app generates a fresh 32-byte cryptographically random receipt (64 uppercase hexadecimal characters), stores it securely before requesting deletion, and includes it in the request. The server commits a hash of the receipt in the same transaction as account deletion. `POST /api/account/deletion-status` accepts that secret receipt and returns 204 only when deletion was confirmed; 404 is not proof that the account still exists. Receipts expire after 30 days, and expired hashes are removed when either deletion endpoint is subsequently used. The receipt is a secret and must not be placed in URLs or logs. Apply the `AddAccountDeletionReceipts` migration before deploying this API version.

To run the account deletion and email integration tests, start the API against a disposable local SQL database in Development with `Email__From=test@example.test`, `Email__PublicUrl` set to its loopback URL, `Email__Smtp__Host=127.0.0.1`, `Email__Smtp__Port` set to an unused local port, `Email__Smtp__AllowInsecureLocal=true`, and `Testing__AuthPermitLimit=500`. Set `WORKOUTBUDDY_TEST_API_URL` to that API URL and `WORKOUTBUDDY_TEST_SMTP_PORT` to the same SMTP port, then run `node --test --test-concurrency=1 backend\WorkoutBuddy.Api\account-email.integration.mjs backend\WorkoutBuddy.Api\account-deletion.integration.mjs`. The test mailbox only listens on loopback; insecure SMTP is allowed only in Development and only for a loopback host. Tests create and delete accounts; never point them at a database containing real data. GitHub Actions is configured to run these tests against a disposable SQL Server container, run the mobile checks, and publish a short-lived API build artifact; it does not deploy anything.

To test encrypted account keys across API restarts, configure a migrated, disposable loopback database, set `WORKOUTBUDDY_TEST_DATABASE_DISPOSABLE=true` and `WORKOUTBUDDY_TEST_SMTP_PORT` to an unused local port, and run `node --test backend\WorkoutBuddy.Api\account-keyring.integration.mjs` after the Release build. The test requires OpenSSL and creates its own API and loopback mailbox. This local test does not replace checking key persistence and recovery on the hosted deployment.

Sync merges activity records by ID so entries created offline on multiple devices are retained. Profile and routine use last-write-wins timestamps. The current app has no delete/edit flows for logged activity; add tombstones before implementing deletions so they can sync safely.

Activity sync uploads batches of at most 100 records and downloads revision-checked pages. A failed transfer leaves local data intact and retries from the beginning; batches merge by ID, making retries safe. The server still enforces a 5 MB request limit, and the app reports an error if an individual record, profile, or program cannot fit in its conservative 500 KB batch budget. Update the server before deploying an app that uses batched sync; the original endpoint remains available to older apps with its previous limits. Data removed by older app versions' local history caps cannot be recovered by this change. The server currently stores and processes a full snapshot on each batch, so very large histories may require a database-backed incremental sync design.

## Preparing for app stores

Expo Build can build and sign Android and iOS apps in the cloud from Windows; a Mac is not required for building or submitting. The profiles in [eas.json](./eas.json) provide development, internal preview, and production builds. Before using them:

1. Both store identifiers are set to `com.huffinstudios.workoutbuddy` in [app.json](./app.json). Confirm the identifier is available in both store consoles before the first release; changing it after publication creates a separate app.
2. Link this repository to the correct Expo account/project with `npx eas-cli@latest init`. Set the public HTTPS API endpoint as `EXPO_PUBLIC_API_URL` in the matching Expo environment (`development`, `preview`, or `production`). This value is bundled into the app and is not a secret. Do not put database credentials, signing keys, or other secrets in `EXPO_PUBLIC_` variables.
3. Configure store accounts and signing credentials. Android requires a Google Play developer account; iOS requires Apple Developer Program membership and App Store Connect access. Expo can manage signing credentials. Build with `npx eas-cli@latest build --platform all --profile production`; use the preview profile for internal testing. See [Expo Build setup](https://docs.expo.dev/build/setup/) and [store submission](https://docs.expo.dev/deploy/submit-to-app-stores/).
4. Test offline use, sync, account changes, and upgrades on an Android emulator and, when available, real Android and iOS devices. An iOS simulator build can be created from Windows with `npx eas-cli@latest build --platform ios --profile ios-simulator`, but running that build requires access to an iOS simulator on a Mac or a compatible remote service. Google Play's [pre-launch reports](https://support.google.com/googleplay/android-developer/answer/9842757) can also exercise uploads on test-lab Android devices when capacity permits; they do not replace testing the full account flows. Store builds are not automatically published: complete store listings, privacy disclosures, review, and release steps in the respective consoles. Android submission can use Expo Submit after creating the app in Play Console and configuring a Google service account. Personal Play developer accounts created after November 13, 2023 must complete a closed test with at least 12 testers opted in continuously for 14 days before applying for production access.

The staging hosting path uses Azure Container Apps for the ASP.NET Core API and Neon PostgreSQL for account and sync data. Azure Files provides persistent Data Protection key storage. Configure HTTPS, secrets outside source control, restricted database access, backups and restore testing, monitoring, alerts, and a deliberate migration process before production. A phone stores its own local data; signed-in sync copies data to the hosted database. A missing API URL leaves the app in offline-only mode, not a connected production configuration.

For staging, estimate Container Apps, Azure Files, monitoring, database, email, and backup charges before provisioning. Free allowances and budget alerts are not spending caps. The API's required configuration is `ConnectionStrings__DefaultConnection` and `Jwt__SigningKey`, supplied as protected server settings or secret references, not mobile build variables. Use a pooled TLS connection for API traffic and a direct TLS connection for migrations. Apply EF migrations deliberately against the intended database before deploying the matching API version; do not run migrations against production from an unverified development environment. The `workoutbuddy-api` GitHub Actions artifact contains published API binaries, not a deployment. Test the staging URL separately before a production Expo build.

**Release blockers:** configure and test real email delivery and durable token keys; test account deletion and recovery on real devices; host and verify the web deletion page. Provide a real privacy policy, support contact, accurate Apple privacy and Google Data safety/health disclosures, and production-ready icons and store screenshots. Review retention, backup deletion, access controls, dependency advisories, and applicable health-data obligations with the operator before collecting real user data. The existing app icon is a placeholder. Do not publish until these are addressed and a production security and recovery review is complete.

Expo SDK 58 removes the vulnerable URI decoder previously brought in by Expo Router. `npm audit --omit=dev` still reports three moderate findings in the Expo fingerprint tooling dependency chain; review them before release rather than forcing an incompatible major dependency override.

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

This project uses Expo SDK 58, so it needs a matching development build. Existing development builds must be rebuilt after the SDK upgrade. If building directly from a local `android` directory created with SDK 57, preserve any local changes and regenerate it using Expo's [SDK upgrade guidance](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/); it is ignored by Git and is not changed by this upgrade.

On Windows, run `npm run android:windows -- --device Pixel_8` instead of `npx expo run:android`. This command works around SDK 58's Windows prebuild and CMake path limits by installing the locked dependencies and generating Android in a short, per-user-protected temporary directory on the system drive. It includes local `.env` configuration, but does not copy existing `android` or `ios` directories, signing keys, or symbolic links. It removes the temporary project when the command exits; a forced termination may require removing the displayed temporary directory manually. The system drive must allow directory creation, and uncached npm packages require network access. Each run is a fresh build and can take several minutes. This is for local emulator/device testing, not store signing.

The versioned Expo dependency patch is applied by `npm ci`; review it when upgrading Expo. The `android-build` CI job builds an x86_64 emulator APK on Linux without signing it for release. Expo cloud builds are another alternative.

Build and install the development app the first time on Windows:

```bash
npm run android:windows -- --device Pixel_8
```

On macOS or Linux, use `npx expo run:android --device Pixel_8`.

For subsequent runs, start Metro in development-client mode and press `a` to open the emulator:

```bash
npx expo start --dev-client --lan
```

If port 8081 is already in use, start Metro on another port, for example `npx expo start --dev-client --lan --port 8082`.

## Potential next steps

- Add deletion tombstones and explicit conflict resolution before supporting edit/delete operations on synced records.
- Consider fetching new exercise catalog revisions in the background while keeping the bundled catalog as the offline fallback.
