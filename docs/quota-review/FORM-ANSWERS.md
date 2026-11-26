# Audit & Quota Extension Form — answers

Form: https://support.google.com/youtube/contact/yt_api_form
Google Cloud project number: **628796796417** (Project ID `phonq-504811`; enter the number).
Submit from the Google account that owns the project. Do not submit twice.

Fill these first (see `MEASUREMENTS.md`):

- [ ] Live public URL: `______________________________`
- [ ] Peak general units/day: `______`
- [ ] Peak search calls/day: `______`
- [ ] Days at cap in last 14: `______`
- [ ] Requested general units/day: `______`
- [ ] Requested search calls/day: `______` (general must equal 100 × this number)

---

## Section 1 — Request Type

- Reason for request: **Complete a compliance audit to request for additional quota**

## Section 2 — Organization and Contact Information

- Applying as: **As an individual user** (use "organization" only if you registered a legal entity)
- Full legal name: **Heshan Sanjuka**
- Organization's legal name: **Heshan Sanjuka** (required even for individuals; use the entity name if registered)
- Parent company: leave blank
- Primary website: **live Phonq URL**
- Country: **Other (please specify)** → **Sri Lanka**
- Street address / city / state-province / postal code: your real contact address
- Category: **Media and Entertainment**
- Business type: **Independent Developer/Sole Proprietor** (or "Other" → "Open-source hobby project" if you prefer; do not claim nonprofit unless registered)
- Primary contact name: **Heshan Sanjuka**
- Primary contact email: **hexsyro@gmail.com**
- Technical contact: check **Same as Primary Contact**
- Business contact: check **Same as Primary Contact**

## Section 3 — Business Model and Google Contacts

- Organization work related to YouTube: paste from `JUSTIFICATIONS.md` → "Section 3"
- Primary audience: **General Public** (optionally also **Software Developers**)
- Revenue model: **Free service (we do not charge users)**
- Advertising displayed: **Not applicable** (no ads anywhere in Phonq)
- Commercial use approval: **No, we have not received approval** — the project is non-commercial; say so in the description
- Google representative: **No, I do not have a Google representative**
- How you first learned about the YouTube Data API: **Google Developer Documentation**
- Content Owner ID / Google Ads customer IDs: leave blank

## Section 4 — API Client Overview and Access Information

- API Client Name: **Phonq**
- Does the name contain "YouTube": **No, the name does not contain "YouTube"**
- Primary Access URL: **live Phonq URL** (must be publicly reachable)
- Privacy Policy URL: **live URL of `/legal/privacy`** (must show the YouTube section + Google Privacy Policy link + deletion policy)
- Terms of Service URL: **live URL of `/legal/terms`**
- Is the API Client public or private: **Yes** (public)
- Demo username/password / login URL / special instructions: leave blank unless a reviewer truly needs an account. YouTube gap-fill is reachable without login.

## Section 5 — Use Cases and Quota Extension Details

- How many project numbers: **1**
- Google Cloud Project Number: **628796796417**
- Use case: **Websites & Mobile Apps** — "embedding YouTube video content within news sites, blogs, or third-party applications". Optionally check **Others (Please specify)** and paste: "Open-source music discovery for a niche genre; YouTube fills catalog gaps and plays via the official IFrame player."
- OAuth type: **No** — Phonq uses a server-side API key for public video metadata. Google OAuth is only for Phonq account login and requests no YouTube scopes.
- Analytics acknowledgement: only check if you use the Analytics API / derived metrics; Phonq does not.
- Expected API Usage Volume: choose the bracket matching your measured general units (e.g. **10,000 to 100,000 requests per day**).

### Endpoints to select

Check only these:

- `youtube.search.list`
- `youtube.videos.list`
- `youtube.playlistItems.list`

Do not check `channels.list` (no longer called), `videos.insert` (no uploads), or anything else.

### Quota boxes

- Requested quota: **Above Default quota**
- Total Per Day Quota (general): `[Z]` — paste "Section 5 — general quota justification"
- `youtube.search.list` checkbox: check it
- `search.list` Total Per Day Quota: `[S']` — paste "Section 5 — search.list justification"
- `videos.insert`: leave unchecked

Keep `[Z] = 100 × [S']` so `YOUTUBE_DAILY_QUOTA=[Z]` keeps Phonq's internal counter aligned with the approved buckets.

## Section 6 — Additional Evidence and Documentation

Upload the files listed in `EVIDENCE-CHECKLIST.md`:

- Privacy Policy screenshot (YouTube sections, Google Privacy Policy link, deletion policies)
- Homepage screenshot (Privacy Policy link visible, YouTube branding visible)
- Terms of Service documentation
- Architecture diagram + user-flow diagram (export the `.mmd` files to PNG/PDF)
- OAuth flow screenshots, player/embed screenshots (conditional)
- Optional: README, LICENSE, quota usage chart, reproducibility notes

## Section 7 — Attestations and Submission

Check every attestation: YouTube API Services ToS, Google Privacy Policy, Developer Policies, termination understanding, demo-account waiver (if applicable), accuracy of information, consent to processing (including automated/LLM-based review), and support recording consent.

## After submission

- Save the case number and the email that owns the project.
- Watch that inbox; answer follow-ups from the same Google account.
- If rejected, fix the stated reason and use the appeal form: https://support.google.com/youtube/contact/yt_api_appeals
- After approval, set `YOUTUBE_DAILY_QUOTA` in production to the approved general number, and use the quota only for the approved use case. A materially new use case requires a new audit.
- A compliance re-audit is expected about every 12 months; keep this folder updated.
