# Plebeian Signer (from-scratch edition)

A Nostr signer for Chrome, Brave, Edge and Firefox. It keeps several Nostr identities in a vault locked by your passphrase, signs for websites only when you say so, and alerts you when a Plebeian market order or auction involves you.

Written from scratch: no code from the existing Plebeian Signer or any other open-source project, and no third-party libraries. Cryptography uses the browser's built-in WebCrypto plus hand-written secp256k1/BIP-340, ChaCha20, NIP-44, NIP-04 and bech32, checked against the official test vectors.

## Install on Brave (or Chrome / Edge)

1. Download `plebeian-signer-1.3.1-chrome-brave.zip` from [Releases](https://github.com/PlebeianApp/plebeian-signer-v3/releases) (or build it, see Develop) and unzip it into a folder you'll keep (for example `~/Extensions/plebeian-signer`). If you delete that folder, Brave removes the extension.
2. Open `brave://extensions` (Chrome: `chrome://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json` in it).
5. Pin it: click the puzzle-piece icon in the toolbar, then the pin next to Plebeian Signer.

To update later, replace the folder's contents with the new version and click the reload arrow on the extension's card.

## Install on Firefox

Firefox only installs extensions permanently once Mozilla has signed them. Your options:

- **Try it now (temporary):** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `manifest.json` inside the unzipped Firefox folder, or the `.xpi`. It stays until Firefox restarts.
- **Permanent, unsigned:** in Firefox Developer Edition, Nightly or ESR, set `xpinstall.signatures.required` to `false` in `about:config`, then open the `.xpi`.
- **Permanent, signed (no store listing):** upload the `.xpi` to addons.mozilla.org as a self-distributed (unlisted) add-on. Mozilla signs it, and you download the signed file and install it directly. It is not listed in the store.

Needs Firefox 140 or newer. If Firefox asks, allow the extension on all sites so `window.nostr` is available.

## What it does

- **Identities:** create fresh keys or import an `nsec`, give each one a nickname, colour and a randomly generated "pleb blob" avatar, and switch between them.
- **Passphrase vault:** private keys are encrypted with AES-256-GCM using a key stretched from your passphrase (PBKDF2-SHA256, 600,000 rounds). While unlocked, they're kept in session-only memory, which clears on lock, auto-lock or browser close.
- **NIP-07 signing:** provides `getPublicKey`, `signEvent`, `getRelays`, `nip04.encrypt/decrypt` and `nip44.encrypt/decrypt`. Each site has to ask first, and you can answer Nope, Just once, Always allow or Always block. Your answers are stored per site, per identity and per event kind, and you can revoke them under **Sites**. When several requests are waiting, they're queued in one window, and "Always" clears the matching ones in one go.
- **Plebeian market alerts:** every 1–30 minutes the extension asks your relays for Plebeian order events addressed to any of your identities: new sales (kind 16, type 1), payment requests (type 2), status updates (type 3), shipping updates (type 4), payment receipts (kind 17) and order messages (kind 14). Gift-wrapped private orders (NIP-59 kind 1059) are opened while the vault is unlocked. This is the same event model as Plebeian's own dashboard notifications. Each alert shows the buyer's name and product title where it can find them, adds to the badge count, can pop up a desktop notification, and links to the order on the market. You can point alerts at another Plebeian site (such as a test instance) under **Settings**.
- **Auction alerts (1.2.0):** for your own bids and lots from the last 14 days: **outbid** (a higher kind 1441 bid on a lot you bid on), **sats back in your wallet** (the validators' kind 1443 refund receipt for your bid), **you won** (kind 1445 verdict), **new bid on your lot**, **sold** with the winner and sats, and **ended without a sale** (reserve not met). Each of the four validators publishes the same receipt, so an alert is keyed by bid and shows once. Receipts must be anchored to a committed block (`height` and `hash`).
- **Same chips as the node:** alerts are filed as All, Orders, Shipping, Messages, Bids and Auctions, matching the Plebeian node's notification panel, and each has its own switch in Settings.
- **Paired markets (1.2.0):** when you sign in to a site with this signer, it asks that same site for its public `/api/config`. If the site is a Plebeian node, the signer adds the node's app relay and public relays to the ones alerts read, and links open on that node. Nothing is sent to the site, other sites are never asked, and you can unpair a market under **Settings**.
- **Read on one, read on both (1.3.0):** an alert you read on the market shows as read here, and one you read here shows as read on the market. Each key keeps one encrypted Nostr event (kind 30078, `plebeian:read-marks`, NIP-44 to yourself) holding the time up to which you have read each stream. Relays only see that the event exists, not what it covers. Read marks only ever go up, so two devices can never un-read each other. This needs the signer to be unlocked; while it is locked, reads stay on this device until the next unlock.
- **Buttons always in reach (1.3.1):** the approval window pins Decline, Allow once and Hold to always allow to the bottom. Only the request above them scrolls, so a long event (such as a bid with Cashu proofs) can no longer push them off screen, even in a short window.

- **Connect an app (1.4.0):** apps that can't use the browser, such as [ngit](https://ngit.dev), can ask this signer for signatures over Nostr relays (NIP-46). Paste the app's `nostrconnect://` link under **Sites › Connect an app**, or copy a one-time `bunker://` link into the app. Each app gets its own connection key; your identity keys never leave the vault. Requests show in the normal approval window with the app's name, and you can disconnect it at any time. See [docs/ADR-0001](docs/ADR-0001-connect-an-app.md).

## Log in to ngit with Plebeian Signer

1. Run this, then copy the `nostrconnect://` link it prints:

   ```bash
   ngit account login --interactive
   ```

2. Open Plebeian Signer › **Sites** › **Connect an app**, paste the link, pick the identity and press **Connect**. ngit logs in as that identity.

Or press **Give the app a bunker:// link** instead, copy it, and run `ngit account login --bunker-url "<link>"`. Keep the signer's browser open while ngit signs; each signature asks you in the approval window.

## Privacy

- No analytics, trackers, remote fonts or remote images. Avatars are drawn locally.
- The extension only connects to the relays listed in Settings (defaults: relay.plebeian.market, nos.lol, relay.primal.net), plus the relays of any Plebeian market you have paired and of any app you have connected.
- Public keys, nicknames and site permissions are stored unencrypted so alerts can work while locked. Private keys are only ever stored encrypted.

## Security notes

- The secp256k1 code uses JavaScript BigInt. It is checked against every BIP-340 vector and self-verifies each signature, but BigInt arithmetic is not guaranteed constant-time. That is fine for a personal signer, but it hasn't had an independent audit.
- Without your passphrase there's no recovery. Back up each identity's nsec (Keys → pencil → Show my nsec).

## Develop

```bash
node test/crypto.test.mjs      # 154 official vectors: BIP-340, NIP-44, ChaCha20, NIP-19
node test/readmarks.test.mjs   # read-mark sync with the Plebeian node
node test/auctions.test.mjs    # auction alerts
./tools/build.sh               # builds dist/chrome, dist/firefox and the zips
node test/run.mjs              # full browser run (needs Playwright and ws installed)
```

Design notes live in [`docs/`](docs/), and version history in [CHANGELOG.md](CHANGELOG.md).

Source lives in `src/`: `background.js` (vault, permissions, alerts), `content.js` and `inpage.js` (the `window.nostr` bridge), `ui/` (popup and approval window) and `lib/` (crypto and Nostr).

## Licence

GPL-3.0, the same as the Plebeian app. See [LICENSE](LICENSE). The bundled Plus Jakarta Sans font is under the SIL Open Font License ([src/fonts/OFL.txt](src/fonts/OFL.txt)).
