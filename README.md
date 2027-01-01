# Cotopic

The name people see is set in one place: `app/app-name.json`.

Find the people who are in the same place for the same reason, and talk to them for a day. One code base for the browser, iPhone and Android.

| Folder | What it is |
| --- | --- |
| `app/` | The app for web, iPhone and Android (Expo, React Native, TypeScript) |
| `server/` | API, live chat and the 24-hour cleanup (Node.js, PostgreSQL) |

## Try it on your computer

You need Node.js 22.18 or newer. There is no database to install.

```sh
cd server && npm install && npm run dev      # first terminal
cd app && npm install && npm run web         # second terminal
```

Open the address that Expo prints. To skip Google, sign in with a test name. To chat with yourself, open a second private window with another name. The test sign-in does not exist when `NODE_ENV=production`.

## How it behaves

- **Same reason:** case, punctuation and filler words at the start and end are ignored, so "I am in visa interview today" and "Visa interview" share a group. "Visa appointment" is a different group.
- **Same place:** within 500 metres. Change it with `GROUP_RADIUS_METERS`.
- **Search:** finds the exact words, in order, in the reason or the message.
- **Pins:** others see a spot inside a square of about 220 metres. The exact position is never sent to them and is not stored with the post.
- **24 hours:** expired messages are hidden at once and deleted from the database within a minute while the server runs. Database backups made by your host may keep them longer, so set a short backup period.

## Turn on Google sign-in

The web client id is already in the code (`app/src/lib/google.ts` and `server/src/config.ts`).

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), fill in the consent screen.
2. Open the **Web** client. Add `http://localhost`, `http://localhost:8081` and later your website address as authorised JavaScript origins.
3. Create an **iOS** client with your bundle id, and an **Android** client with your package name and the SHA-1 of your signing key (`npx eas-cli@latest credentials` shows it).
4. Put the iOS client id in `app/.env` as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. The Android client id is not written anywhere, but it must exist.

## Put it online with Render

1. In [Render](https://dashboard.render.com/blueprints), choose **New Blueprint Instance** and pick this repository. Render reads `render.yaml`.
2. Enter a contact email address. Everyone can see it on the rules page.
3. Check the plans and the cost, then approve. The first build takes a few minutes.
4. Copy the site's address and add it to the authorised JavaScript origins of the Google **Web** client.

New code does not go live by itself. Press **Manual Deploy** on the `snaptalk` service when you want it.

### Limits of the free plan

`render.yaml` uses Render's [free plan](https://render.com/docs/free). It suits a trial, not a launch.

- **Sleep:** the server sleeps after 15 minutes without visitors. The next visitor waits about a minute. Expired messages are deleted when it wakes, before it answers anyone.
- **Database:** it stops 30 days after it is created. Render deletes it 14 days later unless you upgrade it. It holds 1 GB and has no backups.
- **Shared limits:** all free web services in a workspace share 750 hours a month, and stop until the next month when those run out. Traffic is limited too. Beyond the limit, Render charges you if a payment method is saved, and otherwise stops the free services for the rest of the month.

To upgrade, change the two plans as the comment in `render.yaml` says. Paid databases have backups, so a deleted message can stay in a backup for a few days.

### Reports

Reports show up in the app. Sign in with the Google account of the contact address, or of `OWNER_EMAIL` if you set it, and open **Me**, then **Reports**. A number on the Me tab shows how many are open. Nothing is sent to you while the app is closed, so look every day.

The same work can be done from a computer with `cd server && DATABASE_URL='<External Database URL>?sslmode=require' npm run moderate`, after you add your own IP address to the database's access list in Render. Remove it again afterwards, and treat the URL like a password.

## Put it online somewhere else

Any host that runs a Docker image and offers PostgreSQL works. Build the `Dockerfile`, then set the values from `server/.env.example`. The site needs HTTPS, because browsers only share a location with secure pages.

Run one copy of the server. Live messages travel inside one process, so a second copy needs a shared channel such as PostgreSQL `LISTEN/NOTIFY` in `server/src/hub.ts`.

## Build the phone apps

The map and Google sign-in are native, so the app does not run in Expo Go.

```sh
cd app
npx eas-cli@latest init                                   # once; put the project id in EAS_PROJECT_ID
npx eas-cli@latest build --profile preview --platform android   # an APK to install directly
npx eas-cli@latest build --profile production --platform all    # for the stores
```

Set the values of `app/.env` as EAS environment variables too, because `.env` is not uploaded. The stores need an Apple Developer account and a Google Play developer account.

### Try the iPhone app without a paid Apple account

The GitHub workflow **iPhone test builds** makes two apps on a GitHub Mac and keeps them for 7 days. The one ending in `-simulator` opens in the iPhone simulator. The one ending in `-device` is unsigned, so sign it with your own Apple account before you install it. The simulator app expects the server on `http://localhost:4000`. The device app uses the live site.

Do not sign a test build with the app ID you plan to use in the App Store. An ID that a free Apple account has registered [cannot be handed over](https://developer.apple.com/forums/thread/843925) to a paid one. `com.snaptalk.app` is such a test ID.

### Build for the App Store

The GitHub workflow **App Store build** signs the app and, if you tick *upload*, sends it to App Store Connect. That does not publish it. It needs a paid Apple Developer account, and in the GitHub repository settings under *Secrets and variables > Actions*:

- Variables: `STORE_APP_ID` (the final app ID), `APPLE_TEAM_ID`, `STORE_GOOGLE_IOS_CLIENT_ID` (a Google iOS client made for that app ID), `ASC_KEY_ID` and `ASC_ISSUER_ID`.
- Secret: `ASC_PRIVATE_KEY`, the whole text of the `.p8` file of an App Store Connect team key. It needs the Admin role, or Apple [does not let it sign](https://developer.apple.com/forums/thread/698117).

Register the app ID by hand first, with *Sign in with Apple* and *Declared Age Range* turned on. Then set `APPLE_CLIENT_IDS` to it on the server and add the new Google client to `GOOGLE_CLIENT_IDS`.

## Before the App Store

- Set a contact address (`CONTACT_EMAIL`, or `EXPO_PUBLIC_CONTACT_EMAIL` on the existing Render service). The server sends it to every app, so the phone apps need no new build. Check reports often, in the app under **Me**.
- Sign in with Apple is included, because Apple asks for a private alternative next to Google sign-in. The server also disconnects a person from Apple when their account is deleted. That needs `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` from a Sign in with Apple key.
- The word filter in `server/src/text.ts` is in English and only reads text, not pictures. Add words in your users' languages with `BLOCKED_WORDS`.

- At every start the phone apps ask the App Store or Google Play for the person's age range where a law requires it (`app/src/lib/age.ts`). The answer is not sent to the server. It works only in apps installed from the stores.
- The stores ask for web addresses. These open without signing in: `/rules` (privacy policy and child safety rules) and `/delete-account`.
- Reviewers cannot pass Google's sign-in checks. Set `REVIEW_CODE` on the server to a random text of at least 20 characters and give it to them. A small "App store reviewer" link then appears under the sign-in buttons and opens one fixed account. Remove the value after the review.

## Checks

```sh
cd server && npm test && npm run typecheck
cd app && npm run typecheck
```

Map: [OpenFreeMap](https://openfreemap.org), with data from OpenMapTiles and OpenStreetMap.
