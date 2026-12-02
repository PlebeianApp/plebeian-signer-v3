# Firefox Add-ons (AMO) submission

Upload: `plebeian-signer-<version>-firefox.xpi`. Free.

- Add-on ID: `plebeian-signer@plebeian.market`, minimum Firefox 140.
- `data_collection_permissions: none` is already in the manifest, so the data form is pre-filled.
- Source code: the code is not minified or bundled, so no separate source upload is needed. If asked, upload the source zip from `git archive` and point to `bash tools/build.sh`.
- Licence: GPL-3.0. Privacy policy: paste `PRIVACY.md`.
- Screenshots: same files as Chrome (`images/1-keys.png` … `5-settings.png`).
- Choose "On this site" (listed) once team testing is done; "On your own" gives a signed xpi for self-hosting.
