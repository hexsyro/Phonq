# Evidence checklist for the audit form

Upload **screenshots / PDFs**, not source files. Redact secrets and personal addresses where possible, but keep names consistent with Section 2.

| Evidence | Form section | Status | How to produce |
|---|---|---|---|
| Privacy Policy screenshot showing the YouTube API section, Google Privacy Policy link, deletion policy, revocation link | 5 + 6 (core) | Content ready — screenshot TODO | Deploy, open `/legal/privacy`, screenshot the "What we never do", "YouTube API Services", "Your rights" and "Data retention" sections. Links must be visibly blue/underlined (the page now linkifies URLs). |
| Homepage screenshot with Privacy Policy link visible and YouTube branding visible | 5 + 6 (core) | TODO | Deploy, capture the landing/footer area with the legal links and a YouTube-sourced track labeled as YouTube. |
| Terms of Service documentation | 5 + 6 (core) | Content ready — PDF TODO | Export `/legal/terms` to PDF (browser Print → Save as PDF). It now states users agree to YouTube ToS and links `youtube.com/t/terms`. |
| Architecture diagram | 6 (required) | Ready — export TODO | Render `architecture.mmd` to PNG (Mermaid Live Editor or `npx mmdc -i architecture.mmd -o architecture.png`). |
| User flow diagrams | 6 (required) | Ready — export TODO | Render `user-flow.mmd` to PNG. |
| OAuth flow screenshots: consent screen, scopes, revocation instructions | 6 (conditional) | TODO | Sign out, start Google login, capture the consent screen; capture Settings → Danger zone showing "Delete YouTube data". Phonq requests no YouTube scopes — say so in the caption. |
| Privacy acceptance screenshot | 6 (core) | Implemented — screenshot TODO | On a clean browser, click a YouTube-sourced track and capture the disclosure dialog with the acceptance checkbox and policy links before playback starts. |
| Player / embed screenshots showing official IFrame player and YouTube branding | 6 (conditional) | Implemented — screenshot TODO | Play a YouTube-sourced track and capture the visible "YouTube" badge on the card/row/player bar plus the IFrame player. |
| Other supporting materials | 6 (optional) | Partly ready | Attach `README.md`, LICENSE (MIT), a redacted chart from `MEASUREMENTS.md`, and the public GitHub URL. |
| Quota usage evidence | 6 (optional, helpful) | TODO | Chart the 14-day `api_call_log` table; include peak units, search calls and quota-blocked days. |

## Product controls to capture

- [x] **Privacy acceptance before feature use.** YouTube playback is gated behind a disclosure dialog with an explicit checkbox and an HttpOnly acceptance cookie; `/api/youtube/fill` and `/api/youtube/resolve` also return 403 until the cookie is present. Screenshot the dialog for the audit.
- [x] **Deletion path.** Settings → Delete YouTube data removes YouTube-derived history and unshared cached metadata; account deletion uses the same cleanup.

## Consistency checks before uploading

- [ ] Legal name, email, website and address match the GCP project owner.
- [ ] Privacy URL and ToS URL are public (no login wall).
- [ ] No API key, token or connection string appears in any screenshot or attachment.
- [ ] The words "YouTube" appear only where the content actually comes from YouTube; Jamendo tracks are labeled as Jamendo.
- [ ] Diagrams show: no download route, IFrame playback only, 30-day metadata window, single GCP project.
- [ ] The repo has no references to multiple projects/keys for quota (fixed in this pack's edits).
