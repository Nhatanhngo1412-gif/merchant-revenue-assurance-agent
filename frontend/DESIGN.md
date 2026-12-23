---
version: alpha
name: RevGuard VPBank Prosperity Ledger
description: Enterprise financial reconciliation and tool-calling revenue assurance workspace styled after VPBank corporate banking identity.
colors:
  bg-canvas: "#F5F8F6"
  bg-surface: "#FFFFFF"
  bg-subtle: "#ECF2EE"
  fg-primary: "#0B1F17"
  fg-secondary: "#3F5249"
  fg-muted: "#64776E"
  brand-primary: "#007A3D"
  brand-primary-hover: "#006130"
  brand-vivid: "#00A859"
  brand-lotus-red: "#E30613"
  border-subtle: "rgba(11, 31, 23, 0.10)"
  border-control: "#7C9287"
  severity-p0: "#B91C1C"
  severity-p1: "#C2410C"
  severity-p2: "#B45309"
  severity-p3: "#1D4ED8"
  severity-p4: "#007A3D"
typography:
  sans:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    lineHeight: 20px
    fontWeight: 400
  mono:
    fontFamily: JetBrains Mono
    fontSize: 13px
    lineHeight: 18px
    fontWeight: 500
  heading:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    lineHeight: 28px
    fontWeight: 700
    letterSpacing: "-0.02em"
  table:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    lineHeight: 18px
    fontWeight: 400
rounded:
  sm: 6px
  md: 8px
  lg: 12px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
---

## Overview

RevGuard is a multi-role B2B banking workspace for VPBank SME merchants, accountants, relationship managers, and internal auditors. It reconciles 2,400 orders across 40 merchants using strict integer-VND contract rules and an 8-tool read-only function-calling AI agent. The visual language follows VPBank's Prosperity Emerald and Lotus Crimson corporate identity over flat, high-density Swiss ledger surfaces without card bloat.

## Colors

Use `{colors.bg-canvas}` as the page ground and `{colors.bg-surface}` for primary ledger tables, top navigation, and slide-over drawers. Interactive solid buttons use `{colors.brand-primary}` (`#007A3D`, WCAG AA 5.45:1 against `#FFFFFF`), while `{colors.brand-vivid}` (`#00A859`) highlights active tab underlines, verified metrics, and brand geometry. Reserve `{colors.brand-lotus-red}` (`#E30613`) and `{colors.severity-p0}` strictly for the Prosperity Lotus emblem and `P0` customer-refund exceptions.

## Themes

| Token | Light Mode (Default) | Dark Mode (`[data-theme="dark"]`) |
| :--- | :--- | :--- |
| `bg-canvas` | `#F5F8F6` | `#0A120F` |
| `bg-surface` | `#FFFFFF` | `#111C17` |
| `bg-subtle` | `#ECF2EE` | `#182620` |
| `fg-primary` | `#0B1F17` | `#ECFDF3` |
| `fg-secondary` | `#3F5249` | `#A7BEB2` |
| `fg-muted` | `#64776E` | `#7A9487` |
| `brand-primary` | `#007A3D` | `#00A859` |
| `border-subtle` | `rgba(11, 31, 23, 0.10)` | `rgba(236, 253, 243, 0.10)` |
| `border-control` | `#7C9287` | `#4B6358` |

## Typography

Use `{typography.sans.fontFamily}` for all Vietnamese and English UI copy to preserve stacked Vietnamese diacritics without clipping. Apply `{typography.mono.fontFamily}` exclusively to order IDs (`ORD-*`), contract/payment/settlement references (`CTR-*`, `PAY-*`, `STL-*`, `BNK-*`, `SHP-*`), masked bank accounts, and JSON tool-call traces. Every currency column and summary KPI must enforce `font-variant-numeric: tabular-nums` and right alignment in tables.

## Layout

Open directly into the operational workspace at `100%` viewport efficiency: a `56px` top command bar, a `42px` flat horizontal module tab bar, one `1px`-divided horizontal summary strip, filter controls, and a full-width ledger table. Do not wrap individual metrics in detached shadow cards.

## Elevation & Depth

Use structural `1px` hairlines (`{colors.border-subtle}`) for workspace tables and summary strips. Apply layered transparent shadows only to floating overlays (`<dialog>` investigation drawer and dropdown popovers) paired with `border: 1px solid transparent` for forced-colors accessibility.

## Shapes

Use `{rounded.sm}` (`6px`) on buttons, inputs, and status badges; `{rounded.md}` (`8px`) on ledger sheets and code/trace blocks; `{rounded.lg}` (`12px`) on modal dialogs. Maintain concentric radii (`outer = inner + padding`) whenever padded containers nest within `24px`.

## Components

- **Ledger Summary Strip**: Single flat surface divided by vertical `1px` hairlines (`divide-x`), replacing multi-card KPI grids.
- **Reconciliation Table**: Native `<table>` with sticky header, right-aligned `tabular-nums` VND columns, semantic severity badge (icon + code + text), and explicit `<button>` row action triggers (never `<tr onClick>`).
- **Investigation `<dialog>` Drawer**: Native `<dialog>` element with `overscroll-behavior: contain`, displaying the 3-column contractual vs actual vs exposure breakdown, expandable 8-tool read-only `tool_calls` trace, and context-aware action gate (disabling claim creation on `P4` / `NO_ACTION_WAIT`).
- **AI & API Settings Inspector**: Live provider preset selector, client-scoped API key & custom Base URL inputs, one-click tool-call connection probe, and read-only Deliverable #8 prompt/schema inspector.

## Do's and Don'ts

- **Do** pair every priority color (`P0`–`P4`) with a distinct icon and text code.
- **Do** gate `:hover` styling inside `@media (hover: hover)` and provide `:active { transform: scale(0.97) }` tactile feedback on buttons.
- **Don't** use purple/indigo gradients, glowing blurs, sparkle AI icons, decorative top-border card stripes, or nested card-in-card cages.
- **Don't** animate high-frequency filter switches, tab switches, or keyboard actions.
