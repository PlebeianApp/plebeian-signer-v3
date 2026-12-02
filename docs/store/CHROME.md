# Chrome Web Store submission

Upload: `plebeian-signer-<version>-chrome-brave.zip` from `bash tools/build.sh`. One-off developer fee: US$5.

## Single purpose
Plebeian Signer holds the user's Nostr keys and signs Nostr events for websites and apps the user approves, with alerts for the user's Plebeian market activity.

## Permission justifications
- **storage**: Stores the encrypted key vault, approved sites and settings on the device.
- **alarms**: Wakes the background worker every few minutes to check relays for the user's market and auction alerts.
- **notifications**: Shows the user's market and auction alerts (orders, bids, refunds).
- **Host permission / content script on all sites**: NIP-07 signers must be reachable from any Nostr website. The script only adds `window.nostr`; every key request needs the user's approval in the popup.
- **Remote code**: No. All code is in the package; CSP is `script-src 'self'`.

## Data usage form
Tick nothing under "collects". Certify:
- Does not sell or transfer user data to third parties.
- Does not use or transfer data for unrelated purposes.
- Does not use or transfer data to determine creditworthiness.

## Images
- Store icon: `docs/store/images/store-icon-128.png` (128×128). Upload it under Store listing → Graphic assets; it is not taken from the zip.
- Screenshots (1280×800): `images/1-keys.png` … `images/5-settings.png`.
- Small promo tile (440×280): `images/promo-small-440x280.png`.
- Marquee (1400×560, optional): `images/promo-marquee-1400x560.png`.

## Visibility
Start as Unlisted for team testing, then switch to Public.
