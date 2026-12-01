# ADR-0001: Connect an app (Nostr remote signing, NIP-46)

Status: Accepted by the owner (2026-12-01).
Applies to: Plebeian Signer 1.4.0.

## Context

Command-line and desktop Nostr apps can't reach a browser extension's `window.nostr`. ngit, which publishes Plebeian's
git repositories over Nostr, logs in either with a pasted nsec or with a remote signer (NIP-46). Pasting an nsec into a
server shell puts the key on that server. Plebeian Signer had no way to act as a remote signer, so there was nowhere to
paste the `nostrconnect://` link ngit shows.

## Decision

Plebeian Signer becomes a NIP-46 remote signer for apps the owner connects by hand.

1. **Two ways in.** Paste a `nostrconnect://` link the app shows (the app picks the relays and a secret), or copy a
   `bunker://` link the signer makes (the signer picks the relays and a one-time secret, valid for 10 minutes).
2. **One fresh key per connection.** Each connection gets its own remote-signer keypair, used only to talk to that
   app. The identity's own key never leaves the vault and is used only to sign or decrypt what the owner approves.
   The connection key is kept unencrypted in extension storage, like site permissions, so the signer can answer
   `ping` and route requests while locked. It can't sign anything on the identity's behalf.
3. **Same approvals as websites.** A connected app is treated like a site whose origin is `app:<connection id>`. Every
   `sign_event`, encrypt and decrypt request shows in the normal approval window with the app's name, and the owner
   can answer Decline, Allow once, Hold to always allow or Always block. Always-answers are stored per app, per
   identity and per event kind, and can be removed. Connecting counts as allowing the app to read the public key of
   the identity chosen at connect time; nothing else is pre-approved, even if the app asks for permissions in its link.
4. **Only the connected app.** Requests must be signed by the client key bound at connect time, NIP-44 (or legacy
   NIP-04) encrypted to that connection's key, and less than two minutes old. Anything else is ignored. Each request
   is answered once, even if relays deliver it again. At most 20 requests per app wait in the approval window.
5. **Relays only while needed.** The signer keeps relay connections open only while at least one app is connected,
   and only to that app's relays (up to five, `wss://` only). It sends a small message every 20 seconds so Chrome
   keeps the background worker alive, and a one-minute alarm reconnects after the browser restarts it.
6. **Disconnecting.** Removing an app in Sites › Connected apps deletes its connection key and its permissions. A
   `logout` request from the app does the same. Old connections can't be revived with an old secret.
7. **Methods.** `connect`, `get_public_key`, `sign_event`, `nip04_encrypt`, `nip04_decrypt`, `nip44_encrypt`,
   `nip44_decrypt`, `ping`, `get_relays`, `switch_relays` (answers `null`: the app's relays are kept) and `logout`.
   Anything else gets an error, as the spec requires.

## Consequences

- An app can only get signatures while the browser is open and, for anything beyond its public key, while the vault
  is unlocked. That is the point: the key stays in the browser.
- Firefox may pause the background script between alarms, so a request can wait up to a minute for the reconnect.
  Apps usually retry; if one times out, run the command again.
- Client metadata (name, url, image) is shown as a hint only and is never used to decide anything.
- The link a user pastes is trusted to name the right app. The approval window always shows what is being signed,
  so a spoofed name can't sign anything silently.
