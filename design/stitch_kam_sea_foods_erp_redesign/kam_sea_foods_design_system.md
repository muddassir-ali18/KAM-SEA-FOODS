---
name: "KAM SEA FOODS — Enterprise ERP Design System"
description: "An Apple-inspired, high-clarity light-mode enterprise ERP design system in deep navy and ocean blue, tailored for KAM SEA FOODS wholesale, distribution, and retail operations in India."
---

## Overview

The **KAM SEA FOODS ERP** design system translates complex seafood wholesale, cold-storage inventory, billing, and accounting workflows into a calm, fast, and unmistakable workspace. Built for business owners, accountants, managers, and floor staff—including middle-aged users—it prioritizes legibility, generous breathing room, and error-proof financial clarity over decorative flair.

- **Style:** Modern Corporate & Apple-inspired Minimalism — crisp white cards on cool coastal-neutral surfaces, restrained navy and ocean blue accents, and tabular numeric alignment.
- **Target Audience:** Internal KAM SEA FOODS staff (`admin`, `sub_admin`, `staff`) managing daily fish/prawn/crab/squid/lobster trades, credit collections, supplier payables, and batch stock.
- **Regional Standard:** Indian business conventions throughout — INR (`₹`) with Indian lakh/crore grouping (`₹31,65,715.00`), `DD/MM/YYYY` and `DD MMM YYYY` date formats, `Asia/Kolkata` timezone, and GST-ready billing fields.

## Colors

The palette pairs **Deep Navy** (`primary`) for authority and primary navigation/headers with **Ocean Blue** (`secondary`) for interactive actions and active states, grounded on pristine white (`surface-container-lowest`) and subtle coastal-mist (`surface` / `surface-container-low`) backgrounds.

- **Primary (`#002547` / `#0B3B68`):** Deep maritime navy for sidebar branding, primary headings, and high-emphasis controls.
- **Secondary (`#006399` / `#147DBC`):** Ocean blue for primary CTAs, active navigation pills, links, and focus rings.
- **Tertiary (`#002A26` / `#0D9488`):** Deep seafoam teal for secondary accents and cold-chain/inventory highlights.
- **Semantic Status:** Strictly reserved for financial and operational meaning — `success` (`#006C4A`) for paid/collected/in-stock, `warning` (`#904D00`) for pending balances/low stock/expiring batches, and `error` (`#BF0715`) for overdue/spoiled/destructive actions.

```yaml
colors:
  primary: "#002547"
  on-primary: "#FFFFFF"
  primary-container: "#0B3B68"
  on-primary-container: "#EAF1FF"
  secondary: "#006399"
  on-secondary: "#FFFFFF"
  secondary-container: "#E7F2FF"
  on-secondary-container: "#003352"
  tertiary: "#002A26"
  on-tertiary: "#FFFFFF"
  tertiary-container: "#E0F5F2"
  on-tertiary-container: "#003732"
  error: "#BF0715"
  on-error: "#FFFFFF"
  error-container: "#FFEDEA"
  on-error-container: "#93000B"
  success: "#006C4A"
  on-success: "#FFFFFF"
  success-container: "#E6F7EF"
  on-success-container: "#003825"
  warning: "#904D00"
  on-warning: "#FFFFFF"
  warning-container: "#FFEDE3"
  on-warning-container: "#4D2600"
  background: "#F5F7FA"
  on-background: "#0B1C30"
  surface: "#F8F9FF"
  surface-dim: "#E2E8F0"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#EFF4FF"
  surface-container: "#E5EEFF"
  surface-container-high: "#DCE9FF"
  surface-container-highest: "#D3E4FE"
  on-surface: "#0B1C30"
  surface-variant: "#EDF1FB"
  on-surface-variant: "#43474F"
  outline: "#737780"
  outline-variant: "#C3C6D0"
  inverse-surface: "#0B1C30"
  inverse-on-surface: "#EAF1FF"
  inverse-primary: "#A3C9FE"
  ocean-500: "#147DBC"
  ocean-600: "#006399"
  navy-900: "#001C38"
```

## Typography

A three-role Google Font system engineered for rapid scanning of mixed text, Indian currency figures, and invoice/batch codes:

- **Headline (`Mulish`):** Clean geometric sans with open counters for page titles, KPI figures, and section headers.
- **Body (`Instrument Sans`):** High-legibility neo-grotesque for form labels, table cells, navigation items, and helper copy. Minimum body/table text is `14px` (`body-md`) to ensure effortless reading for middle-aged staff.
- **Mono (`Spline Sans Mono`):** Tabular monospace for invoice numbers (`#93`, `PUR-20261126-0016`), batch/lot IDs, weights (`9.75 kg`), and aligned INR figures (`tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Mulish"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The desktop shell (`1440px` and `1280px`) uses a persistent collapsible left sidebar (`260px` expanded, `72px` collapsed) paired with a fluid main workspace (`max-w-[1440px]`, `24px`–`32px` page padding) and a sticky `64px` top header bar containing breadcrumbs, global search, and quick-access user role status. On tablet (`768px`) and mobile (`390px`), the sidebar collapses into a slide-over drawer and multi-column KPI/table grids stack cleanly into single-column cards.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved through crisp `1px` `outline-variant` borders on pure white (`surface-container-lowest`) cards resting over the `background` (`#F5F7FA`), complemented by ultra-subtle ambient shadows (`0 1px 3px rgba(11, 28, 48, 0.05)`). Interactive hover states lift slightly via border darkening (`outline`) and subtle surface tinting (`surface-container-low`) rather than heavy drop shadows or glassmorphism.

## Shapes

Generous, friendly Apple-inspired rounding softens data-heavy ERP tables and forms without sacrificing density:

- **Cards & Data Tables:** `12px` (`rounded-md`)
- **Inputs, Selects & Buttons:** `8px` (`rounded-DEFAULT`)
- **Badges, Pills & Status Chips:** `9999px` (`rounded-full`)
- **Modals & Drawers:** `16px` (`rounded-lg`)

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are immediate and business-like: hover/focus states resolve in `120ms`, while collapsible sidebar groups, drawers, and modals enter in `200ms` with smooth deceleration. Nothing loops or bounces, and `prefers-reduced-motion` disables non-essential transitions.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, clear, and operational — never salesy or jargon-heavy.
- **Capitalisation:** Sentence case for helper text and table descriptions; Title Case for navigation items, page titles, and primary action buttons (`New Invoice`, `Record Collection`, `Add Stock Entry`, `Save as Excel`, `Print Preview`).
- **Terminology:** Preserve exact KAM SEA FOODS terms (`Bill No.` / `B.NO`, `Previous Balance`, `Grand Total`, `Collections`, `Pending Sales`, `Cash Sales`, `Sub Admin`, `GSTIN`). Clearly label unimplemented future modules with a `Proposed` badge in the sidebar so staff never confuse planned features with live workflows.
- **Formatting:** Always format currency in Indian numbering (`₹4,23,539.25`), weights with explicit units (`9.75 kg`, `500 g`, `2 boxes`), and dates in `DD MMM YYYY` or `DD/MM/YYYY` (`Asia/Kolkata`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
