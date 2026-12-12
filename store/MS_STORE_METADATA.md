# KinKeeper — Microsoft Store Metadata (EN)

> All user-visible store copy is English. Product name: **KinKeeper**. Publisher: **LxStudio**.

## Identity

| Field | Value |
|---|---|
| Product name | KinKeeper — Local-first family care coordination with AI weekly summaries |
| Publisher | LxStudio |
| Category | Health & Fitness |
| Age rating | Everyone (E) — no adult content, no data collection beyond local processing |
| Primary language | English (United States) |
| Price tier | Free with optional one-time Pro upgrade ($24.99 one-time) via Paddle (out-of-band) |

## PWABuilder inputs

| Field | Value |
|---|---|
| App URL | https://lm203688.github.io/kinkeeper-lx/ |
| Web manifest URL | https://lm203688.github.io/kinkeeper-lx/manifest.webmanifest |
| Package name | com.lxstudio.kinkeeper |
| Publisher display name | LxStudio |
| Support URL | https://lm203688.github.io/kinkeeper-lx/ |

## Short description (74 chars, limit 100)

> Local-first family care coordination with AI weekly summaries

## Long description

Coordinate care for the people you look after in one local place: add family members, log medication, appointments and care tasks, see today's medication and care schedule, and get an AI weekly summary from your own records. Bring your own Gemini key: requests go directly from your browser to the provider. All data stays on your device. No servers, no accounts, no telemetry.

**Everything is stored on your device.** No servers, no accounts, no telemetry. AI features use your own key (Google Gemini); requests go directly from your app to that provider — we are not in the middle.

**Free** — no account, no sign-up:
- Care for 1 family member, log up to 20 care events per week, plus 3 AI weekly summaries per month

**Pro (one-time, via Paddle)**: Everything in Free, no weekly or monthly limits, unlimited family members and a full care log export ($24.99 once).

**FAQ**

- **Where is my family care data stored?** On your device in IndexedDB. Nothing is uploaded, and the app works offline.
- **How does the AI weekly summary work?** It uses a bring-your-own-key model. Your recent care records are sent straight from your browser to the provider you configure (Gemini); we are not in the middle and we do not store the request.
- **Is this medical advice?** No. KinKeeper is a care coordination log and planning aid. Medication reminders and the AI summary are informational; always follow the guidance of your family member's care team.
- **Is there a free version?** Yes - 1 family member, up to 20 care events per week and 3 AI weekly summaries per month are free. Pro removes the limits and adds unlimited members and CSV export.
- **How much is Pro?** $24.99 one-time, no subscription.

## Keywords (8)

family care, caregiver, care coordination, medication reminder, care log, family health, care schedule, ai care summary

## Screenshots (1920×1080, English captions — CAPTURE ON A REAL DEVICE BEFORE SUBMITTING)

| File | Caption |
|---|---|
| `screenshots/01-shot1.png` | Family profile: name, relation, care role and birth year |
| `screenshots/02-shot2.png` | Care events: medication, appointment, care task and other, with time and notes |
| `screenshots/03-shot3.png` | Medication reminders: name, dose and daily schedule, with a today list |
| `screenshots/04-shot4.png` | AI weekly summary from your own records (bring your own Gemini key) |
| `screenshots/05-shot5.png` | Care task assignment to a family member |

## Icons

- 44×44 (store), 50×50, 120×120, 192×192, 512×512 (repo `icons/`, all generated at assembly).
- Design: product icon glyph, no text.

## Legal / privacy URLs (live)

- Privacy policy: https://lm203688.github.io/kinkeeper-lx/pages/privacy.html
- Terms of service: https://lm203688.github.io/kinkeeper-lx/pages/terms.html
- Refund policy: https://lm203688.github.io/kinkeeper-lx/pages/refund.html

## Release notes

v1.0.0 initial release.

## Open item — out-of-band Paddle (O3)

The Pro upgrade is purchased through **Paddle** (out-of-band checkout), not Microsoft IAP. This path is validated live on PicPress Pro and TextLoom (both MSIX + out-of-band Paddle). If certification flags in-app payments, submit the free-tier store build and keep the PWA (with Paddle Pro) as the full version.
