# DESIGN INVENTORY — KAM SEA FOODS ERP UI REPLICATION

**Source of Truth**: `design/stitch_kam_sea_foods_erp_redesign/` (extracted cleanly from `stitch_kam_sea_foods_erp_redesign.zip`)  
**Legacy Reference Assets**: `design/stitch_kam_sea_foods_erp_redesign/screenshot_2026_12_14_*/screen.png` (20 captures) + `frontend/public/{kam-logo.png,favicon.png,apple-touch-icon.png}`  
**Target Stack**: React 18.3 + Vite 5.4 + React Router 6.28 + Axios 1.7 + Tailwind CSS v3 + `@tailwindcss/forms` (local compile matching Stitch Tailwind config verbatim)

---

## 1. DESIGN SYSTEM TOKENS (EXTRACTED FROM `kam_sea_foods_design_system.md` & `<script id="tailwind-config">`)

### 1.1 Color Palette (Light-Mode Ocean & Deep Navy)
| Token | Hex | Semantic Role |
|---|---|---|
| `primary` | `#002547` | Deep Navy — sidebar background, primary CTA fill, key headers |
| `on-primary` | `#FFFFFF` | Text/icons on primary fill |
| `primary-container` | `#0B3B68` | Hover/subtle nav surface on primary sidebar |
| `on-primary-container` | `#EAF1FF` | Text on primary container |
| `secondary` | `#006399` | Ocean Blue — active sidebar nav pill, secondary actions, links, brand badge |
| `on-secondary` | `#FFFFFF` | Text/icons on secondary fill |
| `secondary-container` | `#E7F2FF` | Ocean tint badge/chip background |
| `on-secondary-container` | `#003352` | Text on secondary container |
| `tertiary` | `#002A26` | Deep Sea Green accent |
| `on-tertiary` | `#FFFFFF` | Text on tertiary |
| `tertiary-container` | `#E0F5F2` | Teal tint container |
| `on-tertiary-container` | `#003732` | Text on tertiary container |
| `error` | `#BF0715` | Overdue, Delete, Critical/Negative alerts |
| `on-error` | `#FFFFFF` | Text on error fill |
| `error-container` | `#FFEDEA` | Soft error chip/alert surface |
| `on-error-container` | `#93000B` | Text on error container |
| `success` | `#006C4A` | Seafoam Green — Paid, Cash, Positive Trend |
| `on-success` | `#FFFFFF` | Text on success |
| `success-container` | `#E6F7EF` | Paid/Present pill background |
| `on-success-container` | `#003825` | Text on success container |
| `warning` | `#904D00` | Amber — Pending / Partial / Low Stock |
| `on-warning` | `#FFFFFF` | Text on warning |
| `warning-container` | `#FFEDE3` | Pending/Proposed/Warning pill background |
| `on-warning-container` | `#4D2600` | Text on warning container |
| `background` | `#F5F7FA` | Main content canvas background |
| `on-background` | `#0B1C30` | Default page text |
| `surface` | `#F8F9FF` | Top bar/filter surface tint |
| `surface-dim` | `#E2E8F0` | Dimmed surface |
| `surface-bright` / `surface-container-lowest` | `#FFFFFF` | Elevated cards, tables, sticky header, modals |
| `surface-container-low` | `#EFF4FF` | Soft row hover / filter chip / table header fill |
| `surface-container` | `#E5EEFF` | Soft active surface |
| `surface-container-high` | `#DCE9FF` | Stronger highlighted tint |
| `surface-container-highest` | `#D3E4FE` | Saturated highlight tint |
| `on-surface` | `#0B1C30` | Primary body/heading text |
| `surface-variant` | `#EDF1FB` | Variant surface fill |
| `on-surface-variant` | `#43474F` | Secondary labels, captions, table column headers |
| `outline` | `#737780` | Subtle border / placeholder icon tone |
| `outline-variant` | `#C3C6D0` | 1px hairline card/table/input borders |
| `inverse-surface` | `#0B1C30` | Toast / dark badge surface |
| `inverse-on-surface` | `#EAF1FF` | Text on dark toast |
| `inverse-primary` | `#A3C9FE` | Subtle subtitle/icon on deep navy sidebar |
| `ocean-500` | `#147DBC` | Active accent stroke / secondary spark |
| `ocean-600` | `#006399` | Same as secondary |
| `navy-900` | `#001C38` | Deepest sidebar border & gradient anchor |

### 1.2 Typography & Google Fonts
Imported cleanly in `frontend/index.html`:
- **`Mulish`** (`wght@600;700`) → `.font-display`, `.font-headline`
- **`Instrument Sans`** (`wght@400;500;600;700`) → `.font-title`, `.font-body`, `.font-label`
- **`Spline Sans Mono`** (`wght@500`) → `.font-mono` (used with `tabular-nums` for `₹` amounts, invoice IDs, phone numbers, counts, dates)
- **`Material Symbols Outlined`** (`wght,FILL@100..700,0..1&display=block`) with `.material-symbols-outlined` constrained to `1em x 1em`, `line-height: 1`, `overflow: hidden`.

Exact Scale:
- `display-lg`: `36px` / `44px`, `-0.5px`, `700` (`display-lg-mobile`: `28px` / `34px`, `-0.25px`, `700`)
- `headline-lg`: `28px` / `36px`, `-0.25px`, `700`
- `headline-md`: `22px` / `28px`, `-0.15px`, `700`
- `title-lg`: `18px` / `24px`, `0px`, `600`
- `title-md`: `16px` / `22px`, `0px`, `600`
- `body-lg`: `15px` / `22px`, `0px`, `400`
- `body-md`: `14px` / `20px`, `0px`, `400`
- `body-sm`: `13px` / `18px`, `0px`, `400`
- `label-lg`: `14px` / `20px`, `0.1px`, `600`
- `label-md`: `12px` / `16px`, `0.25px`, `600`
- `label-sm`: `11px` / `14px`, `0.4px`, `600`
- `mono-md`: `13px` / `18px`, `0px`, `500`

### 1.3 Spacing, Radii, Elevation & Transitions
- **Spacing**: `gutter-xs: 4px`, `gutter-sm: 8px`, `gutter-md: 16px`, `gutter-lg: 24px`, `gutter-xl: 32px`, `section: 40px`, `page-margin: 24px`
- **Radii**: `sm: 4px`, `DEFAULT: 8px`, `md: 12px`, `lg: 16px`, `xl: 20px`, `full: 9999px`
- **Motion**: `state-change: 120ms ease-out`, `surface-enter: 200ms cubic-bezier(0.2, 0, 0, 1)`, `surface-exit: 150ms cubic-bezier(0.3, 0, 1, 1)`
- **Elevation**: Zero heavy drop shadows on content cards (`border border-outline-variant bg-surface-container-lowest rounded-md`). Sticky header `z-20`, mobile drawer overlay `z-50`, toast bottom-right `z-50 shadow-lg bg-inverse-surface text-inverse-on-surface`.

---

## 2. SHELL & LAYOUT GEOMETRY (SHARED ACROSS APP)

- **Login Screen (`kam_sea_foods_login`)**: Full-height 12-column grid (`grid-cols-1 lg:grid-cols-12`), Left 5 columns (`lg:col-span-5`) Deep Navy `#002547` editorial brand panel (gradient blur, set_meal brand badge, display-lg headline, 3 role highlight cards `Ocean/500`-tinted borders), Right 7 columns (`lg:col-span-7`) centered `max-w-[440px]` white card (`rounded-md border border-outline-variant p-8`).
- **Standard App Shell (17 screens + Business Settings)**:
  - Outer flex container: `min-h-screen flex bg-background text-on-surface` (note: Stitch HTML exports carry `data-stitch-vh="min-h-[1024px]===min-h-screen"`).
  - **Desktop Sidebar (`aside#erp-sidebar`)**: `hidden lg:flex flex-col shrink-0 bg-primary text-on-primary border-r border-navy-900 min-h-screen`. Expanded width: `w-[264px]`; Collapsed width: `w-[76px]` (`sidebar-collapsed` hides `.sidebar-label` text and centers icons cleanly). Note: `design_system.md` prose mentions `72px`, whereas every `code.html` toggle script sets `w-[76px]` — **matched to `w-[76px]`**.
  - **Mobile Drawer (`#mobile-drawer`)**: `fixed inset-0 z-50 lg:hidden flex` with backdrop `bg-on-background/50` and `w-[280px] bg-primary text-on-primary`.
  - **Top Sticky Header (`header`)**: `h-16 (64px) bg-surface-container-lowest border-b border-outline-variant px-gutter-md lg:px-gutter-lg flex items-center justify-between gap-gutter-md sticky top-0 z-20`. Contains mobile menu button (`lg:hidden`), breadcrumb trail / context badge, optional global search input (`Dashboard`, `Collections`, `Customers`, `Seafood Inventory`), live IST date/time badge (on Dashboard), notifications/role chip, and signed-in user avatar (`M` / initials + Name + Role).
  - **Main Workspace (`main`)**:
    - Standard width (`16` screens): `flex-1 p-gutter-md lg:p-gutter-lg max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-lg` (`gap-gutter-md` on Sales POS).
    - Record Collection: `max-w-4xl` (`896px`) centered container.
    - Business Settings: `max-w-5xl` (`1024px`) centered container.

---

## 3. COMPLETE SCREEN INVENTORY (ALL 19 STITCH SCREENS)

| # | Stitch Folder & File | Route(s) in React App | Roles Allowed | Layout & Key Interactive States | Backend / Data Source |
|---|---|---|---|---|---|
| 1 | `kam_sea_foods_login/code.html` | `/login` | Public | 5/7 split-screen. Role selector (`super_admin`, `admin`, `sub_admin` [Accountant], `sales`, `staff` [Attendance]), ID/Email, Password + eye toggle, Forgot Password hint toggle, Remember Me checkbox. | Real `POST /api/auth/login` for `admin`, `sub_admin`, `staff` (fallback/isolated mock auth for `super_admin`, `sales`, or offline dev preview). |
| 2 | `kam_sea_foods_dashboard/code.html` | `/` (and `/accountant` overview) | `super_admin`, `admin`, `sub_admin` | Sidebar + 64px header (search, IST clock chip, MGM avatar). Date range filter tabs (`Today`, `Last 7 Days`, `This Month`, `This Quarter`, `This Year`, `All Time`). 6 KPI cards (`xl:grid-cols-3`). 12-col split: 8-col Weekly Sales vs Collections SVG grouped bar chart + Recent Invoices table; 4-col Low-Stock Alerts + Pending Deliveries (`Proposed`). | Real `/api/reports/summary`, `/api/invoices`, `/api/stocks` + fallback/proposed delivery preview from `mockErpService`. |
| 3 | `kam_sea_foods_sales_pos/code.html` | `/pos`, `/sales-pos` | `super_admin`, `admin`, `sales` | POS sidebar variant + `Role: Sales (POS)` header chip & Sales Reports link. 4 Shift Strip KPIs (`shift-strip`). 7-col Product Catalog (search input, 5 category pills: `All Items`, `Fresh Fish`, `Prawns & Shrimp`, `Crabs & Shellfish`, `Squid & Specialty`, 3-col clickable product cards) + 5-col Active Bill (`Bill #`, Clear Bill, Customer selector, cart list with `-0.5`/`+0.5 kg` qty steppers & delete, Totals box with Packaging/Ice ₹50 & GST 0%, 4 Payment Mode buttons Cash/UPI/Card/Credit, Hold Bill, Complete & Print). | Real `/api/products`, `/api/customers`, `/api/stocks`, `POST /api/invoices` (real cash/credit bill creation) + isolated local shift/hold storage in `mockErpService`. |
| 4 | `kam_sea_foods_invoice_list/code.html` | `/sales`, `/invoices`, `/pending-sales`, `/cash-sales` | `super_admin`, `admin`, `sub_admin`, `sales` | Print Preview, Save as Excel, New Invoice CTA. Dual 2-col Today's Sales & All Time Sales 4-metric cards (`Revenue`, `Collected`, `Pending Due`, `Bills`). Search bar + status pills (`All`, `Pending / Sent`, `Paid / Cash`, URL route presets `/pending-sales` & `/cash-sales` preselect filter cleanly!). 9-col Invoice table with View/Print/Delete actions & pagination footer (`Previous`, `1..N`, `Next`). | Real `GET /api/invoices` (paginated/filtered), `DELETE /api/invoices/:id`, `GET /api/invoices/:id/bill-pdf`, `utils/excel.js` & `utils/print.js`. |
| 5 | `kam_sea_foods_create_invoice/code.html` | `/invoices/new`, `/accountant/invoice`, `/invoices/:id/edit` | `super_admin`, `admin`, `sub_admin`, `sales` | Arrow-back header + dynamic `Bill #` pill. `Credit Invoice` / `Cash Sale (Walk-in)` toggle + Cash Sales warning banner. Customer Account select + Invoice Date (`DD/MM/YYYY` / date picker) + Previous Balance lookup. Editable Seafood Line Items table (`Seafood & Batch`, `Weight / Qty`, `Unit`, `Rate (₹)`, `GST %`, `Line Total`, remove row, `+ Add Seafood Item`). Sticky 4-col Invoice Summary (Subtotal, Bill Discount, GST Tax, Current Bill Total, Previous Balance, Grand Total box, Payment Received Now, Closing Balance, WhatsApp/SMS checkboxes, Save & Issue Invoice CTA). | Real `/api/customers`, `/api/products`, `/api/stocks`, `POST /api/invoices` / `PUT /api/invoices/:id`. Preserves `invoiceFinancials.js` math. |
| 6 | `kam_sea_foods_invoice_details/code.html` | `/invoices/:id`, `/bills/:id`, `/accountant/invoices/:id` | `super_admin`, `admin`, `sub_admin`, `sales` | Arrow-back header + Invoice Title & Status badge (`PAID` / `PARTIALLY PAID` / `SENT`). Actions: Send WhatsApp, Print Bill, Record Collection link. 8-col Seafood Items Billed table + Linked Payment & Collection History table (`collectedFromInvoice` / customer collections). 4-col Financial Breakdown + Receipt Protection Active card (disables Delete when linked collections exist!). | Real `GET /api/invoices/:id`, `GET /api/customers/:id/financials`, `POST /api/invoices/:id/payments`, `GET /api/invoices/:id/bill-pdf`, `DELETE /api/invoices/:id`. |
| 7 | `kam_sea_foods_customer_list/code.html` | `/customers` | `super_admin`, `admin`, `sub_admin`, `sales` | Import, Print Preview, Save as Excel, Add New Customer toggle. 4 Summary KPIs (`Total Customers`, `Prev. Opening Bal.`, `Total Receivable`, `Total Collected`). Collapsible `#add-customer-card` form (Name, Previous Balance, Phone, Email, Billing Address). Search + 8-col Customer table linking to `/customers/:id`. | Real `GET /api/customers`, `POST /api/customers`, `POST /api/customers/import`, `PUT/DELETE /api/customers/:id`, `utils/excel.js` & `utils/print.js`. |
| 8 | `kam_sea_foods_customer_profile/code.html` | `/customers/:id` | `super_admin`, `admin`, `sub_admin`, `sales` | Arrow back to Customers. Customer Profile header card (Initial avatar, Name, `Active Ledger` pill, Phone/Address, Print Statement, Record Collection CTA). 4 Canonical Financial Summary cards (`Total Billed`, `Total Collected`, `Total Discount`, `Net Balance`). 3-Tab Ledger Panel: `Invoice History`, `Collection History`, `Customer Statement` (canonical verification notice + Date/Particulars/Ref/Debit/Credit/Running Balance table built with `customerStatement.js`). | Real `GET /api/customers/:id/financials`, `GET /api/invoices?customerId=...`, `GET /api/collections?customerId=...`. |
| 9 | `kam_sea_foods_collections/code.html` | `/collections` | `super_admin`, `admin`, `sub_admin`, `sales`, `staff` | Print Preview, Save as Excel, Add Collection CTA (`/collections/new`). 3 Collections KPIs (`Net Collected`, `Total Discount`, `Total Entries`). Search bar + 9-col Collection Records table (`Customer`, `Amount`, `Date`, `Discount`, `Net`, `Payment Method`, `Entered By` Name+Role stacked, `Notes`, `Edit/Delete`). | Real `GET /api/collections`, `PUT/DELETE /api/collections/:id`, `utils/excel.js` & `utils/print.js`. |
| 10 | `kam_sea_foods_record_collection/code.html` | `/collections/new` | `super_admin`, `admin`, `sub_admin`, `sales` | Centered `max-w-4xl` Add New Collection card (`COL-YYYY-XXX` ref chip). Customer Account select, Collection Amount (`₹`), Payment Date, Discount (`₹`) + live Net Applied readout, Payment Method, Linked Invoice (filtered by selected customer), Readonly Receipt Reference, Notes textarea, Entered By identity notice banner, Cancel / Submit Collection CTA. | Real `GET /api/customers`, `GET /api/invoices`, `POST /api/collections` (invalidating invoice/customer caches). |
| 11 | `kam_sea_foods_seafood_inventory/code.html` | `/stocks`, `/products` | `super_admin`, `admin`, `sub_admin`, `sales` | Cold Room Active pill in header, Save as Excel button, route/view switcher if viewing `/products` catalog items as well. 6-col inline Add Stock Entry card (Supplier Name, Seafood Product, Quantity, Unit, Storage Location, Add Stock CTA). Category filter pills (`All Seafood`, `Fish`, `Prawns`, `Crabs`, `Squid & Lobster`) + `Batch & Wastage Columns: Proposed` pill. 8-col Stock & Batch table (Product & Catalog Rate, Supplier, Batch `[Proposed]`, Opening/Purchased/Sold/Available Qty, Wastage `[Proposed]`, Cold Storage, Actions). | Real `GET/POST/PUT/DELETE /api/stocks`, `GET/POST/PUT/DELETE /api/products`, `GET /api/suppliers` + product & batch helper metadata. |
| 12 | `kam_sea_foods_suppliers_purchases/code.html` | `/purchases`, `/suppliers`, `/pending-purchases` | `super_admin`, `admin`, `sub_admin` | Print Preview, Save as Excel, New Purchase Entry toggle. 4 KPIs (`Total Purchases`, `Paid to Suppliers`, `Total Payable`, `Active Suppliers`). Collapsible `#new-purchase-card` form (Supplier, Bill #, Date, Seafood Item & Weight/Qty, Rate, Amount Paid, Notes). 2-Tab Card (`Purchase Bills` tab with Status filter & Edit/PDF/Delete; `Suppliers Directory` tab with Balance, Paid, Purchases Count, Contacts, Edit/Add Supplier). Pre-selects `Suppliers Directory` tab on `/suppliers` and `Pending` filter on `/pending-purchases`. | Real `GET/POST/PUT/DELETE /api/purchases`, `GET/POST/PUT/DELETE /api/suppliers`, `GET /api/purchases/:id/bill-pdf`, `PUT /api/purchases/:id/finalize`. |
| 13 | `kam_sea_foods_financial_reports/code.html` | `/reports`, `/profit-loss`, `/sales/analytics`, `/purchases/analytics`, `/expenses` | `super_admin`, `admin`, `sub_admin`, `sales` | Save as Excel, Print PDF. Interactive Role Preview pill / logged-in Role Badge (`super_admin`, `admin`, `sub_admin` [Accountant], `sales`), `#role-notice` restriction banner when viewing as Sales. Dynamic report selector tabs (`Profit & Loss`, `Sales Analytics`, `Purchase & Supplier`, `Expense Ledger`, `GST Summary`), 12-col split: 8-col detailed financial/expense table (with inline Add/Edit Expense drawer when viewing `/expenses` or Expense Ledger tab) + 4-col Role Snapshot KPI card. | Real `GET /api/reports/summary`, `/api/reports/profit-loss`, `/api/reports/analytics`, `GET/POST/PUT/DELETE /api/expenses`, `/api/invoices`, `/api/purchases`. |
| 14 | `kam_sea_foods_staff_management/code.html` | `/staff` | `super_admin`, `admin` | `Super Admin • RBAC` header pill. Create Staff User toggle + collapsible 4-col form (Full Name/Username, Email/Login ID, Role, Password, Save button). 4 Role Scope Cards (`Super Admin`, `Admin`, `Accountant`, `Sales`). 5-col RBAC Permission Matrix table (`Module`, `Super Admin`, `Admin`, `Accountant`, `Sales`). Active Staff Accounts table (with Delete/Role display). | Real `GET /api/users`, `POST /api/users`, `DELETE /api/users/:id` + isolated mock role/permission matrix & extended roles (`super_admin`, `sales`, `staff`) for visibility. |
| 15 | `kam_sea_foods_attendance_register/code.html` | `/attendance` | `super_admin`, `admin`, `staff` | Save as Excel, Save Register CTA. `Daily Register` / `Monthly Summary` view switcher. 4 Attendance KPIs (`Total Staff`, `Present Today`, `Half-Day / Late`, `Absent / Leave`). Filter toolbar (`Date`, `Branch`, `Search`, `Mark All Present`). Daily Register table with inline Status `<select>` (`Present`, `Half-Day`, `Absent`) + Monthly Summary table. | Isolated `mockErpService` attendance store (`localStorage` backed so it stays interactive without touching backend schemas). |
| 16 | `kam_sea_foods_business_settings/code.html` | `/settings` | `super_admin`, `admin`, `sub_admin`, `sales`, `staff` | Centered `max-w-5xl` container. 3 Settings Tabs: `Business Profile` (Legal Name, Trade Name, Phone, Email, Address), `Invoice & Tax (GST)` (GSTIN, Prefix, Terms, Change Password section preserving `PUT /api/users/change-password`), `Payments & Branches` (Gateway Mode Test, Branches card badged `Proposed`). Role-filtered settings notice/visibility where appropriate. | Real `PUT /api/users/change-password` + `localStorage` persisted tenant UI settings via `mockErpService`. |
| 17 | `kam_sea_foods_orders_deliveries_proposed/code.html` | `/proposed/orders-deliveries` | `super_admin`, `admin`, `sales` | `Proposed Future Module` warning badge in header & inline notice banner. 4 Summary metrics + Wholesale Orders & Dispatch table (Order ID, Customer, Cold Chain Vehicle, Crate Count, Dispatch Window, Status pill). | Isolated `mockErpService` read/interactive demo store (explicitly labelled Proposed). |
| 18 | `kam_sea_foods_seafood_batches_proposed/code.html` | `/proposed/seafood-batches` | `super_admin`, `admin`, `sales` | `Proposed Future Module` badge. 3 Batch KPIs (`Active Lots`, `Expiring < 48h`, `Cold Storage Temp`) + Batch & Lot Traceability table (Lot ID, Catch Date, Origin Vessel/Supplier, Expiry/Grade, Weight Remaining, Temperature). | Isolated `mockErpService` store. |
| 19 | `kam_sea_foods_wastage_spoilage_proposed/code.html` | `/proposed/wastage-spoilage` | `super_admin`, `admin`, `sales` | `Proposed Future Module` badge. 5-col Log Wastage Entry form (Product, Lot/Batch, Qty Lost, Cause, Cold Unit) + Wastage & Spoilage log table with live KPI totals. | Isolated `mockErpService` store. |

---

## 4. LEGACY SCREENSHOT REFERENCES (`screenshot_2026_12_14_*/screen.png` — ALL 20 INSPECTED)

All 20 PNGs are full-bleed dark-mode captures (`#0f172a` canvas, neon cyan gradient active pill, floating voice mic FAB) of the prior Kam Sea Foods ERP UI uploaded as historical context into Stitch:
- `7_52_02_am_ba28f2`: Legacy Login (`Admin` panel login)
- `7_52_21_am_d553d0`: Legacy Accountant Panel (`/accountant` invoice list)
- `7_53_02_am_286e0c`: Legacy Admin Dashboard KPIs
- `7_53_11_am_7ab134`: Legacy Sales Page top (Today's Sales / All Time Sales cards)
- `7_53_21_am_67b433`: Legacy Pending Sales Bills (46 bills table)
- `7_53_31_am_b88e2d`: Legacy Cash Sales (`POS Mode` button, Old Cash Sales)
- `7_53_44_am_98c295` & `7_53_53_am_ef4dee`: Legacy Expenses KPIs & Expense Records table
- `7_54_02_am_b5ae78` & `7_54_09_am_66fcbe`: Legacy Purchases KPIs & Old Purchases table
- `7_54_17_am_9dec22`: Legacy Pending Purchase Bills
- `7_54_29_am_cf132e` & `7_54_41_am_8c77d0`: Legacy Customers KPIs/table & Add New Customer form
- `7_54_49_am_cac010` & `7_55_12_am_dc9ba1`: Legacy Collections KPIs, Add Form & Records table
- `7_55_04_am_48ee34`: Legacy Accountant Collection flow
- `7_55_21_am_c03612` & `7_55_27_am_e4d2a9`: Legacy Suppliers KPIs, Add Form & Suppliers List
- `7_55_34_am_41bf95`: Legacy Products Add/List
- `7_55_41_am_0127b8`: Legacy Profit & Loss / Reports

**Replication Rule**: Never re-introduce legacy dark-mode `#0f172a` CSS, neon cyan gradients, or floating voice microphone FAB from the legacy PNGs; replicate **exclusively** the light-mode Deep Navy / Ocean Blue Stitch `code.html` screens. (Keep `frontend/src/voice/` test modules untouched for unit test compatibility, without rendering voice chrome in the Stitch shell.)

---

## 5. REUSABLE COMPONENTS ARCHITECTURE (`frontend/src/components/stitch/`)

| Component | Maps to Stitch `data-component-id` / Patterns | Responsibility |
|---|---|---|
| `ErpShell.jsx` | Sidebar (`#erp-sidebar`), `#mobile-drawer`, Sticky `header`, Search, Clock, User Chip | Exact `264px`/`76px` Deep Navy `#002547` collapsible sidebar with role-filtered navigation groups (`Overview`, `Sales`, `Purchases`, `Inventory`, `Operations`, `Finance`, `Management`), `Proposed` warning chips, Sign Out footer, responsive `lg:` toggle + mobile overlay drawer, sticky `64px` top header. |
| `KpiCard.jsx` | `card-elevated` | Standard white card (`bg-surface-container-lowest border border-outline-variant rounded-md p-4/p-5`), optional left icon pill, monospace tabular value, subtitle badge. |
| `StatusBadge.jsx` | `badge-success`, `badge-warning`, `badge-error`, ocean/proposed pills | Exact pill tokens: `bg-success-container text-on-success-container`, `bg-warning-container text-on-warning-container`, `bg-error-container text-on-error-container`, `bg-secondary-container text-on-secondary-container`. |
| `DataTableShell.jsx` | `table-standard`, `table-interactive` | White bordered container, header bar with title + record count + optional right controls, responsive `overflow-x-auto`, `bg-surface-container-low` uppercase `label-sm`/`label-md` `thead`, hairline `divide-y divide-outline-variant` rows, empty state. |
| `PaginationBar.jsx` | Invoice List & Customers footer | `Showing X-Y of Z` text + `Previous`, numbered buttons (`bg-primary text-on-primary` active), `Next`. |
| `ToastBanner.jsx` | `.toast` bottom-right feedback | `bg-inverse-surface text-inverse-on-surface px-4 py-2.5 rounded-DEFAULT shadow-lg` feedback notification replacing raw `alert()` where non-blocking. |
| `BrandMark.jsx` | Sidebar brand & Login editorial card | Exact `w-9 h-9 rounded-DEFAULT bg-secondary flex items-center justify-center text-on-secondary` + `<span className="material-symbols-outlined">set_meal</span>` + `KAM SEA FOODS` / `Wholesale & Retail ERP`. |

---

## 6. AMBIGUITIES, GAPS & DOCUMENTED RESOLUTIONS

1. **Missing `@components/*.html` Partial Directory**: `kam_sea_foods_design_system.md` references `@components/badge.html`, `@components/button.html`, `@components/card.html`, `@components/input-field.html`, and `@components/table.html`, which were not packaged in the ZIP, and no Google Stitch MCP server is connected in this environment. **Resolution**: All component classes and `data-component-id` attributes are completely inlined across the 19 `code.html` files and extracted directly from them.
2. **Sidebar Collapsed Width Discrepancy**: `kam_sea_foods_design_system.md` text mentions `72px` (`w-[72px]`), whereas all 18 sidebar-bearing `code.html` files toggle `w-[76px]`. **Resolution**: Match all 18 `code.html` files (`w-[264px]` expanded, `w-[76px]` collapsed).
3. **Viewport Min-Height Export Marker (`data-stitch-vh`)**: Stitch `code.html` files contain `min-h-[1024px]` tagged with `data-stitch-vh="min-h-[1024px]===min-h-screen"`. **Resolution**: Use `min-h-screen` on shell wrappers so desktop (`1440x900`, `1280x720`), tablet (`768x1024`), and mobile (`390x844`) fill the viewport cleanly without artificial vertical scroll padding.
4. **Role Enum Naming**: Stitch Login `<select>` uses `accountant` and `attendance` values, while the existing backend and replication Section 7 specify `super_admin`, `admin`, `sub_admin`, `sales`, `staff`. **Resolution**: Support both cleanly — UI displays `Accountant` for `sub_admin` and `Attendance` (or `Staff`) for `staff`, Login dropdown accepts/normalizes `accountant -> sub_admin` and `attendance -> staff` when hitting real backend auth (`/api/auth/login`), and isolated mock auth handles `super_admin` / `sales` (and offline preview fallback) cleanly without changing backend auth schemas.
5. **Routes Outside the 19 Stitch Folders**: Existing app routes (`/expenses`, `/products`, `/pending-sales`, `/cash-sales`, `/pending-purchases`, `/sales/analytics`, `/purchases/analytics`, `/profit-loss`, `/accountant/*`) must continue working. **Resolution**: Map every existing route to its corresponding Stitch screen with pre-selected tab/filter state (e.g., `/expenses` -> `FinancialReports` initialized on Expense Ledger with full CRUD modal/drawer backed by real `/api/expenses`; `/products` -> `SeafoodInventory` Catalog tab backed by real `/api/products`; `/pending-sales` -> `InvoiceList` initialized to `Pending / Sent`; `/cash-sales` -> `InvoiceList` initialized to `Paid / Cash`; `/suppliers` -> `SuppliersPurchases` initialized to `Suppliers Directory` tab).
6. **Backend-Unimplemented Modules**: `super_admin` governance/RBAC matrix, POS held-bill shift drawer, `attendance` register, `business_settings` GST/branch preferences, and all 3 `_proposed` modules have no backend endpoints today. **Resolution**: Backed by an isolated `frontend/src/services/mockErpService.js` persisted in `localStorage` with realistic domain data and explicit local-only demo notices rather than modifying backend schemas/APIs or fabricating backend success responses.
