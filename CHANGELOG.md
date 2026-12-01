# Changelog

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
