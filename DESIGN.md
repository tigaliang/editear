---
version: alpha
name: EditEar
description: "An editorial audio review tool with a graphite canvas, warm paper controls, a coral splice mark, readable timelines, and plainspoken review records."
colors:
  brand-accent: "#f18b64"
  selection-border: "#b67b60"
  selection-fill: "#342821"
  primary: "#eae7de"
  on-primary: "#171916"
  primary-hover: "#f8f5ed"
  primary-pressed: "#cbc7bc"
  focus: "#f0a783"
  link: "#f1ae8d"
  canvas: "#131512"
  surface-1: "#191b18"
  surface-2: "#1e211d"
  surface-3: "#272a25"
  surface-4: "#2e312b"
  hairline: "#30342d"
  hairline-strong: "#444940"
  control-border: "#777b70"
  ink: "#f2f0e9"
  ink-muted: "#c9c9bf"
  ink-subtle: "#9fa296"
  ink-disabled: "#777b70"
  success: "#82cba1"
  warning: "#e9c27c"
  danger: "#f09295"
  info: "#8ab8df"
  moved: "#b7a5db"
  waveform: "#9da399"
  report-canvas: "#ffffff"
  report-ink: "#202124"
  report-muted: "#565b65"
  report-hairline: "#d7d9de"
  report-accent: "#963e23"
  report-success: "#18794e"
  report-warning: "#976400"
  report-danger: "#9f2638"
  report-info: "#285da8"
  report-moved: "#6046a5"
typography:
  display-xl:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 72px
    fontWeight: 570
    lineHeight: 1.02
    letterSpacing: -3px
  display-lg:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 42px
    fontWeight: 560
    lineHeight: 1.13
    letterSpacing: -1.8px
  page-title:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.6px
  section-title:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  ui:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.5
  caption:
    fontFamily: "Inter, Noto Sans SC, system-ui, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  xs: 4px
  sm: 5px
  md: 6px
  lg: 8px
  xl: 12px
  pill: 9999px
spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 96px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.ui}"
    rounded: "{rounded.sm}"
    padding: 8px 14px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.sm}"
    padding: 8px 14px
  panel:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: 16px
  status-badge:
    backgroundColor: transparent
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: 3px
    padding: 2px 6px
  waveform-panel:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.md}"
    padding: 16px
  timecode:
    textColor: "{colors.ink-muted}"
    typography: "{typography.mono}"
  report:
    backgroundColor: "{colors.report-canvas}"
    textColor: "{colors.report-ink}"
    typography: "{typography.body}"
    padding: 24px
---

# EditEar · Visual and Deliverable Design Specification

Initial design reference: [Linear design analysis in the GetDesign Free Collection](https://getdesign.md/linear.app/design-md) (VoltAgent). This document is the project's sole design specification and defines EditEar's original branding, interface layouts, color palette, audio interactions, and deliverables.

## 1. Product character and design goals

EditEar helps professional podcast and content production teams accurately verify changes and complete their review after receiving a revised edit. Its visual language should convey order, precision, reliability, and restraint, prioritizing the text, timecodes from both versions, and audio evidence users need to make decisions.

- The marketing site pairs generous editorial typography with a focused product demonstration. Use the splice mark, restrained coral lighting, and layered graphite surfaces to express the brand and draw attention to audio evidence.
- Demonstrate realistic editorial changes with playable audio and measured waveforms and timecodes. Use stable layouts and smooth, unobtrusive transitions between examples. Keep playback and automatic advancement controllable, and respect keyboard interaction and reduced-motion preferences. Show workflow previews as a coherent sequence grounded in the same review context. Keep promotional copy and decoration concise.
- The workspace uses dark neutral surfaces, fine borders, consistent visual hierarchy, and compact controls.
- Use warm paper for primary actions and coral for the brand, links, keyboard focus, edit markers, and active selections. Assign separate semantic colors to risks, confirmations, and change types.
- Feedback and review records emphasize conclusions, evidence, versions, and reviewer accountability, making them easy to read, copy, and share.

## 2. Brand, colors, typography, and components

### Brand

The mark is a custom geometric splice built from two offset, interlocking shapes. Their diagonal negative space suggests an edit point and their horizontal arms evoke adjacent audio tracks. Use the original [brand mark](frontend/public/editear-mark.svg) in coral with the EditEar wordmark in warm paper. The [favicon](frontend/app/icon.svg) places the same mark on graphite for recognition at small sizes. Preserve the proportions, diagonal spacing, and single-color silhouette. Extend the same palette, typography, and [brand icon](frontend/public/stripe-brand.png) to hosted payment experiences. The wordmark is compact and unembellished. Use the original mark consistently across brand touchpoints.

### Interface

- Use the dark surface hierarchy from `{colors.canvas}` to `{colors.surface-4}` throughout the workspace. Use `{colors.ink}` for primary content and `{colors.ink-muted}` and `{colors.ink-subtle}` for secondary information. Reserve `ink-disabled` for disabled states.
- Separate regions with fine `{colors.hairline}` or `{colors.hairline-strong}` borders. Use `{colors.control-border}` when a control needs a visible boundary. Establish hierarchy primarily through surface brightness and spacing, with restrained shadows and decoration.
- Use the shared radius and spacing tokens for controls, panels, and status labels. Prefer dividers and spacing to nested cards. Emphasize one primary action per action area, and allow the marketing site more breathing room than the workspace.
- Use Inter for interface text, Noto Sans SC or native Chinese fonts for Chinese text, and Geist Mono for timecodes and technical identifiers. Apply the body typography to long transcript passages and use natural letter spacing for Chinese headings.
- Use compact, subdued styling for secondary workspace navigation, with clear hover and focus states and accessible touch targets.
- English, Spanish, Portuguese, and Chinese share the same component system. Controls accommodate natural text expansion, wrapping, and locale-appropriate number and date formats.
- Language selectors use consistent platform-compatible flag icons and a globe for automatic detection. Provide language names and a usable text fallback across browsers.
- Authentication and terms acceptance share a focused, readable access layout. Use recognizable sign-in provider identities, clear stages and recovery actions, and explicit agreement before proceeding. List each policy once on the terms gate, with Support below the panel. Start the agreement checkbox unchecked and enable the primary action only after explicit selection. Show the signed-in account identity and appropriate account actions in the workspace and public navigation.

## 3. Page layouts

| Page | Main structure |
|---|---|
| Marketing site | Lead with the product's value and an interactive audio review example. Explain the workflow with product evidence and present plans with clear pricing, audio allowances, usage terms, and actions. |
| Plan and usage | Make the current plan, remaining audio minutes, usage progress, renewal or end date, and billing actions easy to find. Use the shared pending, alert, and disabled states. |
| Legal and support | Use localized, readable policy pages with clear effective dates, operator and contact details. Provide consistent access to terms, privacy, refunds, and support. |
| Review guides | Use the public reading layout with one descriptive title, actionable sections, readable lists, and links to the sample comparison, related guide, pricing, and review workspace. |
| Account and consent | Make account and data controls accessible. Require explicit confirmation for destructive actions, show pending and retry states, and present equally accessible analytics accept and decline controls. |
| Episodes and versions | Compact episode list, clear version numbers and dates, current review status, and an action to upload a new version. |
| New comparison | Upload areas explicitly labeled as the original and revised versions, reversible version order, content language, and optional revision requests. |
| Review workspace | Version and review overview at the top, with two waveform tracks, evidence for the active change, and a chronologically sorted review list. Revision requests are available within the same workspace. |
| Feedback and approval | Issue list, timecodes for both versions, transcript evidence, notes, reviewer conclusions, and a clear copy action. Historical snapshots preserve the recorded review conclusion and feedback language. |

Public marketing and policy pages share consistent navigation and a visually distinct footer. Group related links for scanning, keep copyright and analytics preferences understated, and ensure footer links remain accessible across screen sizes. Floating notices stay within the viewport, avoid obscuring the footer, and preserve page layout. Inline links in notices have a visible underline.

On the marketing site, practical review guides and concise questions about capabilities, formats, pricing, limitations, and privacy follow the product demonstration and plans. Use readable text, section dividers and direct links. Public footers provide links to the same page in each supported language.

The Desktop announcement follows the review workflow and precedes web pricing. Pair a large editorial headline and two concise benefits of planned on-device AI with the concept image in a single composition. Blend the artwork into the graphite background with soft edges and restrained coral lighting. Place the waitlist directly below the benefits, alongside the concept image, with a persistent email label, a launch-discount promise, clear email consent, and visible submission feedback. Compose the concept image with two stacked three-dimensional layers. Preserve the recognizable app structure with native chrome, sidebar navigation, two audio timelines, playback controls, changes, and evidence. Use understated placeholder lines for individual episode names, timestamps, or transcript content. Support the app window with a distinct local model substrate featuring a metallic surface, visible depth, and integrated processor markings to convey on-device inference. Use the coming-soon announcement to identify the concept preview. Keep the announcement and signup readable without the image, and stack the copy, preview, and signup on narrow screens.

Prioritize desktop layouts for reviewing long audio files. On wide screens, place the change list and active evidence side by side while keeping the player accessible. Stack them vertically on narrower screens, preserving navigation back to the list and the playback position. Long lists, filenames, and transcripts must support scrolling or wrapping as appropriate.

## 4. Audio evidence and difference markers

- Use consistent track styling for both waveforms. Always label the original version, revised version, and their actual version numbers. Show each track's real timecodes and playable ranges, locating corresponding clips using alignment results.
- Distinguish original A and revised B with text, version labels, and a clear selected state. Apply consistent controls to play, pause, loop, switch versions, and use keyboard shortcuts. Selecting a change locates the corresponding waveform and text evidence together.
- Map an audition across the actual edit boundaries and their surrounding context, including zero-length anchors. In full-episode mode use verified correspondence intervals where available and preserve independent playback positions elsewhere. Preserve listening position and active playback during media refreshes.
- Use neutral gray for the default waveform and clear visual markers for selected clips and the playhead. Identify differences through color, text, or patterns. Mark uncertain regions with labels and dashed lines or patterns.
- Preserve the original transcript language and display text and timecodes for each version independently. Indicate deletions with cues such as strikethrough, emphasize additions, display replacements in pairs, and indicate both original and new locations for moved content.
- Use `MM:SS` for timecodes and `H:MM:SS` for durations of one hour or more. Align precision within each region as needed. Show both endpoints for ranges and identify an anchor when there is no corresponding content. Display fractional seconds when the endpoints of a nonzero range would otherwise have the same displayed whole-second timecode, and for anchors located between whole seconds. The default clip waveform zooms to the selected evidence and its context; full-episode mode restores the complete time axis on both versions.

## 5. Semantic states

Present change type, detection confidence, human review status, and revision request status according to the independent models in the PRD. An item may have a value for each dimension, with a clear text label for each.

| Purpose | Dark interface | White report | Text or shape cue |
|---|---|---|---|
| Addition, confirmed change, or completed request | `{colors.success}` | `{colors.report-success}` | Addition marker, checkmark, and corresponding label |
| Deletion, flagged issue, or incomplete request | `{colors.danger}` | `{colors.report-danger}` | Strikethrough, issue icon, and corresponding label |
| Replacement | `{colors.info}` | `{colors.report-info}` | Replacement label and before/after text |
| Move | `{colors.moved}` | `{colors.report-moved}` | Move label, original and new locations, or directional arrow |
| Suspected change, uncertain evidence, or high-risk warning | `{colors.warning}` | `{colors.report-warning}` | Warning icon, label, and reason |
| Pending confirmation, pending verification, or high-confidence detection | `{colors.ink-muted}` | `{colors.report-muted}` | Status text and corresponding icon |

Give every risk level an explicit text description and a visual marker that can be located quickly. High confidence describes a detection result. Human confirmation records a review conclusion. The overall approval status of a report must reflect the human review outcome for the specific version.

## 6. Copy and deliverable style

Use professional, concise, and specific workflow copy. Lead with the actual edit, action, or result. Use direct labels and concrete sentences. Internal model names and implementation details belong in diagnostics and privacy information. Preserve uncertainty in the review experience without technical jargon or inflated promises. Buttons name the action they perform, such as “Start comparison,” “Listen to revised version,” “Confirm change,” “Flag issue,” and “Copy feedback.” Errors and interruptions explain the current state, affected data, and recovery actions. Preserve uncertainty labels and the corresponding evidence in analysis results.

### Feedback and review records

Use a document-style layout with dark text on a white background and restrained brick-orange accents for links or heading hierarchy. Apply the report-specific semantic colors. Preserve explicit status labels in plain text, grayscale, and copied feedback shared through other channels.

Present the episode and version pair first, followed by the human review conclusion and localized UTC timestamp when available, a summary of changes and revision requests, and outstanding issues with their evidence. Each feedback item identifies the relevant timecode in both versions, necessary transcript excerpts in the original language, and the requested action. Include linked evidence under outstanding revision requests or explicitly indicate when no evidence has been linked. Generate feedback in the user's selected feedback language.

Example (illustrative data)

> Episode 42 · V2 → V3 · Changes requested
>
> 8 revision requests. 6 confirmed complete by a reviewer, 2 outstanding.
>
> **Issue · Numeric replacement**\
> V2 36:23 / V3 35:08\
> **Original** Two million\
> **Revised** Twenty million\
> **Feedback** Please verify the audio and data source to confirm the correct amount.

## 7. Interaction, accessibility, and quality

- Interactive components have applicable default, hover, focus, pressed, disabled, loading, and error states. Use a prominent `{colors.focus}` indicator for keyboard focus. Provide touch targets of at least 44px for frequently used buttons and player controls on touch devices.
- Asynchronous actions retain their label and show the shared loading indicator. Disable the initiating button and dependent actions until the request settles. Use consistent indeterminate loading states and show determinate progress when measurable. Respect reduced motion while keeping loading status visible.
- Maintain a text-to-background contrast ratio of at least 4.5:1 for normal text and at least 3:1 for essential control boundaries and focus indicators. Convey states through both labels and icons. Waveform markers must have accessible text equivalents and an actionable alternative list.
- Keep routine feedback animations quick and subtle, and respect system preferences for reduced motion. Show actual analysis stages and known progress, with clear status for long-running tasks.
- Default, loading, empty, zero-change, low-confidence, error, and partially complete states follow the same layout and semantic conventions.
- Before delivering interfaces and reports, verify all four languages, long transcripts and narrow layouts, keyboard interaction, status recognition, and agreement between actual timecodes and playable evidence.
