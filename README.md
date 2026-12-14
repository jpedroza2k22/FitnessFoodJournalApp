# FFTK Food Journal

A React Native app for tracking food macros by day, including calories and protein.

## Features

- Track food name, calories, and protein for each day
- View daily totals for calories and protein
- Set personal goals for calories and protein in preferences
- Account-separated journal storage in the Fitness for the Kingdom API
- Sign in on iOS or Android with a Techmageddon account; sessions end when the app restarts

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create your local env file:
   ```bash
   cp .env.example .env.local
   ```
   Add your USDA key as `EXPO_PUBLIC_USDA_API_KEY` in `.env.local`.

3. Set production env vars for EAS builds (required for release apps):
   ```bash
   eas env:create --environment production --name EXPO_PUBLIC_USDA_API_KEY --value YOUR_USDA_API_KEY
   ```

4. Start the development server:
   ```bash
   npx expo start
   ```

5. Choose your platform (iOS, Android, or Web) to run the app.

### Local iOS builds

The app uses Expo's scene lifecycle support for iOS 27 SDK builds. The
`withIosSceneLifecycle.js` config plugin registers `ExpoAppSceneDelegate` and
leaves window creation and React Native startup to the scene delegate. It also
preserves Expo lifecycle notifications and deep-link handling.

After generating the native project with `npx expo prebuild --platform ios`,
open `ios/fitnessfoodtracker.xcworkspace` in Xcode and run the MacroTracker scheme on
an iPhone simulator. Simulator builds do not require Apple account signing.
Start Metro with `npx expo start --dev-client` for development builds.
Native lifecycle changes require a rebuild, not just a JavaScript reload.

## Usage

- Sign in with your Techmageddon email and password. Sign out from Preferences.
- Journal data requires an internet connection and is saved to the Fitness for the Kingdom API.
- Existing account-scoped data on this device is migrated at sign-in. If it conflicts with server data, choose which version to keep; the local data is not deleted.
- On the home screen, select a date to view or add foods for that day.
- Add foods by entering name, calories, and protein.
- View totals and compare to your goals.
- Pull down on Summary to refresh journal data from the server.
- Go to Preferences to set your calorie and protein goals.
- Select Manage Data in Preferences to open the client website.

## Testing

Run `node --test ./auth.test.cjs ./journal.test.cjs` to check sign-in, synchronization, and migration.