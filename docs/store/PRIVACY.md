# Plebeian Signer privacy policy

Last updated: 2 December 2026

Plebeian Signer is a browser extension that holds your Nostr keys and signs events for sites and apps you approve. It is free, open source (GPL-3.0) and made by Plebeian.

## The short version

- We collect nothing. There are no analytics, trackers, ads, accounts or third-party fonts.
- Your keys stay on your device, encrypted with your passphrase.
- The extension only talks to the Nostr relays and services described below, and only to do what you asked.

## What is stored, and where

Everything is kept in the browser's own extension storage on your device:

- Your Nostr private keys, encrypted in a vault that only your passphrase unlocks.
- Your identity names, profile pictures and banners (copied from your public Nostr profile).
- The sites and apps you approved, and what each may do.
- Your settings: relays, alert choices, marketplace address.
- Recent alerts and which ones you have read.

Nothing is sent to Plebeian or anyone else. Removing the extension deletes all of it.

## Network connections

The extension connects only to:

- Nostr relays you choose. Defaults: relay.plebeian.market, nos.lol, relay.primal.net. Used to publish what you sign, read your own profile and receive your market and auction alerts.
- Profile relays purplepag.es and relay.nostr.band, to fetch your public profile (name, picture, banner).
- Blossom media servers (blossom.primal.net, nostr.download, 24242.io), only when you upload a picture yourself.
- A Plebeian node you sign in to: after you sign in, the extension reads that site's public `/api/config` (no cookies, nothing sent) so your alerts match the node's.
- plebeian.market, or the marketplace you set, when you open a link from an alert.

These services see your IP address like any website would. Everything the extension publishes to relays is public Nostr data that you approved.

## Permissions

- storage: keep your encrypted vault and settings.
- alarms: check for new alerts in the background.
- notifications: show market and auction alerts.
- Access to sites: lets any site ask for your public key or a signature (NIP-07). Nothing happens without your approval.

## Children

The extension is not aimed at children and collects no personal data from anyone.

## Changes and contact

Changes are recorded in this file and the CHANGELOG. Questions: open an issue at https://github.com/PlebeianApp/plebeian-signer-v3/issues.
