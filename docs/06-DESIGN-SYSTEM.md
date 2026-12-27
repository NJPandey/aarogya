# AarogyaOS — Design System

**Aesthetic:** *Warm clinical calm meets liquid precision.*  
**Personality:** assured, unhurried, precise, human, quietly premium.  
**Inspiration:** the airy editorial hierarchy, generous radii, monochrome confidence and soft liquid accents of modern agentic/productivity software — adapted for an Indian OPD, not copied from a medical template.

---

## 1. Why this palette

Most hospital software reaches for sterile blue-white and red alerts. That reads as institutional and tiring across a 10-hour OPD. AarogyaOS instead uses colours with intent:

| Role | Token | Value | Why |
|---|---|---|---|
| Canvas | `--bg` | `#F4F1EA` warm ivory | Paper-like, glare-reducing over long sessions; establishes calm “desk” |
| Surface | `--surface` | `#FBFAF6` warm white | Clean but not clinical; cards feel like good stationery |
| Raised / overlay | `--surface-raised` | `#FFFFFF` | Crisp focus for dialogs, menus, inputs |
| Ink | `--ink` | `#132C28` deep forest-black | High contrast (~13:1 on ivory) without harsh pure black |
| Brand / primary | `--pine-800` / `--pine-900` | `#1B5147` / `#123B34` | Deep pine = trust, steadiness, life. Used for primary actions, sidebar, brand moments. Distinct from generic “hospital blue” |
| Accent | `--marigold` | `#EAA34D` | Warmth, optimism, Indian everyday familiarity. Only for emphasis, highlights, active markers, hero art — never body text on light backgrounds |
| Soft brand | `--mint` / `--sage` | `#D6E6DC` / `#B9CDBD` | Tinted backgrounds for stable/positive/selected areas |
| Calm support | `--sky` / `--sky-deep` | `#D4E4EC` / `#466F86` | Information, diagnostics, paediatric category; keeps the palette from being only green/orange |
| Critical | `--danger` / `--clay` | `#B6523F` / `#C45B44` | Brick-red reads human, not alarmist; reserved for errors, allergies/severe, critical results |
| Warning | `--warn` | `#9A6625` on `--sand-soft #F4E5C9` | Low stock, due follow-up, pending collection |
| Success | `--success` | `#2F735A` on `--mint` | Completed, normal, dispensed |
| Text secondary | `--muted` | `#61736C` | ≥ 4.5:1 on surface at 13px+ |
| Borders | `--line` | `rgba(19,44,40,.10)` | Hairline structure without heavy grids |

**Category tones** (all applied to a soft tinted icon tile + matching text token, never full-bleed):
- **Metabolic / General Medicine:** mint + pine
- **Cardiology:** rose `#F5DDD6` + brick `#9A4A3B`
- **Paediatrics:** sky + `#3C6880`
- **Respiratory:** pale eucalyptus `#DCEAE2` + `#2E6B57`
- **Musculoskeletal:** sand `#F2E4C9` + `#8B642A`
- **Neuro / Mental health:** lilac `#E6DFF0` + `#62517E`
- **Digestive:** apricot `#F8E1D0` + `#9A5B32`

Dark theme: canvas `#0C1513`, surface `#121E1B`, raised `#172622`, ink `#EEF4EE`, muted `#93A79F`, primary `#6FB8A0`, line `rgba(230,242,235,.10)`. The sidebar becomes `#091210`. Marigold stays `#F0B365` and remains decorative/accent.

All colours are declared once as CSS custom properties in `:root` and `[data-theme="dark"]`; no component hard-codes hex values. Light is the default; the top-bar theme toggle updates `data-theme` on `<html>` and persists to `localStorage.aarogya-theme`.

## 2. Typography

| Role | Family | Size / line | Weight | Use |
|---|---|---|---|---|
| Display | **Newsreader** (variable, optical size) | 40/44 desktop → 30/34 mobile | 500 | Page headline, login statement, section hero numbers; optional italic for one human phrase |
| Title | Newsreader | 26/32 | 500 | Card feature headings (e.g. “Today's OPD”) |
| UI | **Manrope** variable | 14/20 base; 13/18 compact | 500–700 | Navigation, controls, body, tables |
| Label / eyebrow | Manrope | 11/14, tracking 0.08em, uppercase | 700 | Section eyebrows, badges, table headers |
| Data | Manrope tabular numbers (`font-variant-numeric: tabular-nums`) | 13–28 | 600–700 | Vitals, tokens, counters, stock |
| Code | system `ui-monospace` | 12/18 | 500 | Patient codes, ICD codes, metadata |

Fonts are self-hosted through `@fontsource-variable/manrope` and `@fontsource/newsreader`; there is **no request to Google Fonts** at runtime. Headings use the serif to bring an editorial, human, “doctor's notebook” feel; controls stay crisp sans for legibility. Type scale is fluid via `clamp()` for page titles.

## 3. Layout & spacing

- 4px base grid; common steps 4, 8, 12, 16, 20, 24, 32, 40, 56, 72.
- Desktop shell: 248px sidebar + main; top bar 68px sticky; content max-width 1400px; outer padding 32px (24px ≤ 1200, 16px mobile).
- Cards: radius 24px, 1px line, internal padding 24px (20px compact); subtle shadow `0 1px 2px rgba(19,44,40,.04), 0 16px 40px -28px rgba(19,44,40,.22)`.
- Controls: inputs 44px height, radius 14px; buttons 40px default / 44px large, radius pill/`14px` depending on context; icon buttons 40px. Focus ring: 3px soft marigold/pine mix outside the control with 2px offset.
- Sidebar: deep pine `--pine-900` with a faint radial glow; brand at top; clinic chip; nav items with 40px height, 12px radius; active state = translucent white glass fill with soft inner border + marigold dot; role label at top; user mini-card bottom.
- Liquid moments: abstract blurred organic blob gradients (`filter: blur(50px)`, opacity ≤ 0.5) inside login hero, greeting hero card, and large empty states only. Never behind long-form content or tables.
- Category art: local vector compositions combining organic tone-coloured blobs and a lucide icon; used on demo role tiles, care-pathway cards and empty states. Decorative elements are `aria-hidden`.

## 4. Components (implemented class families)

| Component | Notes |
|---|---|
| `.btn` | Variants: primary (pine fill, ivory text), secondary (raised white, line border), ghost, sun (marigold, ink), danger-soft, icon. Pending state: spinner + `aria-busy`; disabled opacity |
| `.card` / `.stat-card` | Rounded surface; optional interactive hover lift (≤ 2px) and tone art |
| `.badge` | Soft-tint pill, 11px uppercase-ish, status dot optional: success, warning, danger, info, neutral, pine, sun |
| `.field`, `.input`, `.select`, `.textarea` | Labels above, hint/error below, 44px height, 14px radius; `.input-group` for units |
| `.segmented` | Pill container with sliding/filled active item; used for filters/tabs; buttons with `aria-pressed` |
| `.toggle` | Track 38×22, thumb 18, sun/pine when on; `role=switch aria-checked`; label always visible |
| `.range` | Custom-styled track gradient pine→marigold, 20px thumb with ring; output bubble/value shown numerically |
| `.table` | Header eyebrow, row hover, no vertical borders; responsive card variant on mobile where needed |
| `.tabs` | Underline/pill tabs linked to URL search param on profile |
| `.modal` | Centered dialog 560–760px; overlay blurred dark; header, body scroll, footer sticky; Escape closes; labelled by title; click backdrop closes only non-destructive forms after confirm warning not required |
| `.drawer` | Right sheet 520px for pharmacy Rx/lab result/day care detail; full-width on mobile |
| `.popover` | Notification panel: 380px, rounded 20px, list rows, unread tint, footer mark-all |
| `.toast` | Bottom-right stack, icon + message + close, auto-dismiss, live region |
| `.skeleton` | Shimmer in soft mint/ivory, used in card/list placeholders |
| `.empty` | Small vector art + heading + one-line guidance + optional CTA |
| `.avatar` | Initials in tinted circle; size variants sm/md/lg/xl |
| `.timeline` | Vertical line with tone icon nodes and date column; cards for visit/lab/care |
| `.prescription` | Shared paper-like sheet used in review modal, screen view, and print |

## 5. Motion

- 140–200ms for hover/press; 240ms for drawers/modals (opacity + 8px translate, `cubic-bezier(.22,1,.36,1)`).
- No auto-rotating content, bounces, or looping attention-seekers. Notifications pulse only for unread count once on arrival (CSS animation) then rest.
- `@media (prefers-reduced-motion: reduce)` disables transforms/animations and smooth scrolling.

## 6. Accessibility & content

- Colour is never the only carrier: status chips include text; critical results include an icon/label; unread shows a numeric badge and bold weight.
- Contrast targets: body ≥ 4.5:1, large display ≥ 3:1, focus ring ≥ 3:1. Muted text is not used below 13px.
- All inputs have associated `<label>`; icon-only buttons have `aria-label`; dialogs use `role="dialog" aria-modal="true"` and title id; toggle uses `role="switch"`; toasts are in an `aria-live="polite"` region.
- Headings are hierarchical: one `<h1>` per page (PageHeader), section `<h2>`s.
- Buttons use action verbs (“Start consult”, “Finalize visit”, “Dispense medicines”, “Save observations”) and show progress while pending. Errors are written in plain language with a next step.
- Empty states explain why nothing is there and what to do next.
- Touch targets ≥ 40px; tables horizontally scroll or convert to cards at narrow widths.

## 7. Content voice

Warm, direct, clinically precise, never cute on safety-critical surfaces. Use “patient” and “visit”, “finalize” (not “submit”), “results ready”, “dispense”. Avoid blame (“You forgot…”) and jargon where a front-desk user may read it. Numbers use `en-IN` formatting (₹, DD MMM YYYY). Times are 12-hour in the UI (e.g. 09:30 am) while stored in 24-hour form.

## 8. Imagery & icons

- **Icons:** Lucide, 1.75–2px stroke, 16/18/20px; consistent usage (Stethoscope for OPD, Pill for pharmacy, FlaskConical for lab, HeartPulse for vitals, etc.).
- **Vector category art:** inline SVG blobs/gradients + icon, defined once in `CategoryArt` (tones: mint, sky, rose, sand, lilac, apricot). No stock photos of unknown patients (privacy + synthetic-data integrity).
- **Logo:** a rounded organic “a” seed shape with a subtle medical plus cut-out, SVG in pine + marigold. Wordmark uses Newsreader italic “Aarogya” + small tracked `OS`.
- **No external images or trackers** load at runtime.

## 9. Responsive breakpoints

| Width | Behaviour |
|---|---|
| ≥ 1280 | Full shell; 2–3 column dashboards; 248px sidebar |
| 1024–1279 | Sidebar 216px; grids collapse to 2 columns |
| 768–1023 | Sidebar becomes slide-in drawer via menu; page padding 20px; queues and rails stack |
| ≤ 767 | Single column; top bar 60px; cards padding 16–20; sticky action bars; tables scroll or become cards; modal/drawer near-full-screen |
| ≤ 420 | Typography scales down; buttons wrap; hide non-essential meta; touch-first nav |

## 10. Design QA checklist

- [ ] Palette tokens only, both themes; no unreadable low-contrast text.
- [ ] Page title, breadcrumbs and next action obvious within 2 seconds.
- [ ] Every interactive element keyboard reachable with visible focus.
- [ ] No content jump/layout shift on data load (skeletons match).
- [ ] Empty/loading/error states exist for each network surface.
- [ ] Long patient names, 2-line medicine instructions and 200% zoom do not clip critical info.
- [ ] On 390px, primary journey (start consult → finalize; block → book → check in; dispense; result) remains reachable.
