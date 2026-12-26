# Changelog

## 1.6.0 (2026-12-26)
- Node alerts: problems on a Plebeian node you run (a service down, disk filling, backups missing, a low Security Audit score) show in Alerts. A "Your nodes" card at the top lists each node with open alerts; tap it to open that node's Admin › Node alerts.
- A "Resolved" message from the node closes the matching alert and doesn't add to the badge.
- Only trusted from nodes you've signed in to with this signer: the node's app key is saved when you pair, and a DM from any other key is never shown as a node alert.
- New "Your nodes" switch under Settings › Alerts.
- Friendlier wording on every approval. Reading a message is now "Open a message sent to you", with a reminder to allow it only if you trust the site.
- Sharing your public key is now "Let this site know it's you", and says your secret key never leaves the signer.
- Sign-ins name the relay or website and say nothing is posted. Uploads, likes, zaps, deletes, relay lists, app connections, app settings and unfamiliar requests all reworded in plain language.
- Saved permissions in Sites read the same way ("Open messages sent to you", "Send private messages") instead of Encrypt/Decrypt.

## 1.5.4 (2026-12-07)
- Approval window in plain words: each request says what it does ("Post a public note", "Place a bid", "Send a private message", "Update your profile") with one line on what that means.
- Who is signing is now large and obvious: avatar, "Posting as" and the identity's name. The npub is no longer shown there.
- Friendly previews instead of code: notes read like a post (links and hashtags highlighted, image links shown but never loaded), bids show the sats and the lot, profile changes are listed field by field, follows show a count, zaps show the amount. Data attached to a note shows as rows.
- Names you already know (from alerts) are used for the other person, e.g. "Encrypted so only Kiln & Coin can read it".
- The raw event is still one tap away under "See the technical details".

## 1.5.3 (2026-12-02)
- Firefox add-on review warnings: 28 down to 0 (`addons-linter`).
- All popup and prompt markup now goes through one helper (`setHTML` / `addHTML` in `src/ui/common.js`) instead of `innerHTML` and `insertAdjacentHTML`. Values were already escaped with `esc()`; the helper also parses the markup in an inert document and drops scripts, frames, `on…` handlers and `javascript:` links, so a missed escape cannot run code.
- Firefox for Android: minimum version set to 142, the first that supports the manifest's data-collection setting. Desktop Firefox stays at 140.

## 1.5.2 (2026-12-02)
- Toolbar, tab and extension icons are the pink P on a transparent background, filling the whole icon, so it is as large as other extensions' icons on dark and light toolbars. The store icon keeps its dark tile.
- Welcome badge: the logo sits in a round disc centred in the ring, and the P bounces inside it like a ball, squashing as it lands, instead of a rounded square drifting across the circle.

## 1.5.1 (2026-12-02)
- Larger toolbar and extension icons: the rounded tile fills the whole icon and the pink P is about twice as big, so it matches other extensions in the toolbar.
- Store icon (128 × 128) added to `docs/store/images/store-icon-128.png`.

## 1.5.0 (2026-12-01)
- Identity cards show the identity's Nostr profile banner as their background, with a soft indigo-to-magenta rise from the bottom. Name, Active and key are outlined so they read on any banner. Cards without a banner keep their colour gradient.
- Cleaner card layout: avatar, name and Active along the top, key at the bottom left, all 16 px from the edges. The created/imported date is no longer shown on the card.
- Cards are shorter (128 px instead of 196 px) and the previous and next cards peek in at the sides. Click a peeking card, a dot, or use the arrow keys to switch identity; swiping still works.
- Banners are refreshed from each identity's profile (kind 0 `banner`) when the signer unlocks and when the popup opens (at most every 10 minutes, or straight away for identities never checked), so they appear after upgrading without locking first.

## 1.4.0 (2026-12-01)
- Connect an app (NIP-46 remote signing): paste an app's `nostrconnect://` link, or give it a one-time `bunker://` link that works for 10 minutes. Tested with ngit 3.2.0 (`ngit account login`).
- Each connection has its own key. Requests go through the same approval window, labelled with the app's name; only "read public key" is allowed automatically. Disconnecting, or the app logging out, deletes the connection key and its permissions.
- Approvals read git events by name: announce a repository, publish repository state, send a patch, open a pull request or issue, and status changes.
- See [docs/ADR-0001](docs/ADR-0001-connect-an-app.md).

## 1.3.1 (2026-12-01)
- The approval window pins Decline, Allow once and Hold to always allow at the bottom. Only the request scrolls, so long events (such as bids carrying Cashu proofs) can't push the buttons off screen.
- The window opens a little taller (680 px), and a test checks the buttons stay visible at 640, 560 and 480 px.

## 1.3.0
- Read marks shared with the Plebeian node: kind 30078, `d=plebeian:read-marks`, NIP-44 encrypted to yourself. Marks only rise, so devices never un-read each other. See [docs/ADR-0073](docs/ADR-0073-read-marks-shared-with-the-signer.md).

## 1.2.0
- Auction alerts: outbid, sats back in your wallet (validator refund receipts, kind 1443), won, new bid on your lot, sold, ended without a sale.
- Alerts filed under the same chips as the node: All, Orders, Shipping, Messages, Bids, Auctions.
- Paired markets: signing in to a Plebeian node adds its relays to the alerts.

## 1.1.x
- Aurora design (Dusk, Dawn and Daylight themes), profile pictures via Blossom, kind 0 profile editing, fixes.

## 1.0.0
- First from-scratch release: multi-identity passphrase vault, NIP-07 with per-site, per-kind approvals, Plebeian market order alerts.
