# HTML ↔ App Parity Audit

Reference: `CM_Centre_V248.html` (legacy single-file app, ~650 KB / v248)
Current app: React client (`client/src`) + Express API (`server/src`)

Status: `done` = implemented, `partial` = present but simplified, `missing` = not implemented.

## Navigation

The React app already has all 19 HTML tabs under the same 8 groups.

| Group | Tabs |
| --- | --- |
| Overview | Overview |
| Contacts | Profile, People |
| Inventory | Book, Box |
| Transactions | Bill, Payments, Voucher, Digital Receipts |
| Accounts | Day Book, Cash Book, Handover |
| Management | Category, Status, Reports, Special Note |
| Resources | Resources |
| Search | Search |

## Screen audit

### Overview (`ui.tsx` → `Overview`)
- done: profile/people/book/box counts, handover reveal, cash/voucher/bank.
- missing: per-box-type stock ribbon (`buildOverviewBoxesHtml`): Fresh/Used/Damaged per type; expandable cards; live refresh after box movements.

### Profile (`ui.tsx` → `Profile`)
- done: search/pick/create, personal + work + salary + partner ledger + book/box history + referral/relief/assets + status, office boxing embed.
- missing: proof/photo attachments (`v213Pin`, profile photo resize); full personal field set from HTML; department list loaded from `/departments` (currently free text); period / G1-G2 setup used by bill allowance; partner ledger full entry editor and balances; box sub-tabs (Issued Box / Customer & Collection / History) and **My Boxes / With Customers / Total** tables; customer sheet (add customer, box counts, collections, editable sheet download, sheet handover to another profile); collection tracking (month calendar, address filters); profile report exports (sheet actions, print/share/PDF).

### People (`v212.tsx` → `People`)
- done: add/search/trash/restore, payment sheet with date filter.
- missing: name/mobile validation against duplicates, person payment entry directly on sheet, handover/Excel/print actions.

### Book (`ui.tsx` → `Stock`, `digital.tsx` → `DigitalBooks`)
- done: generate books/boxes, preview, issue/return, digital book creation/limit/issue/return, press orders.
- missing: per-serial ledger and bill-leaf history, partial/collected leaf state, book statuses (Non Collected/Partial/Collected/Lost), admin archive/trash (types/stock/books), PDF/print of stock, return-without-collection flow, digital receipt layout + leaf allocation rules from HTML.

### Box (`ui.tsx` → `Stock`, `v248.tsx` → `OfficeBoxing`)
- done: office/field customer boxing, collections, cross-office transfer, field exchange, sequences, transferred issues, multiple-office customers, history, inventory.
- missing: purchase/box stock by condition with return reasons, box issue/return per profile with serial allocation, customer "unlimited boxes/collection" parity, collection tracking calendar, per-serial renumber action after return, box stock print/export, admin trash.

### Bill (`ui.tsx` → `BillScreen`)
- done: create field/non-field bill, preview, save, print, history/archive/search, void API.
- missing: pending bill drafts (resume/cancel), per-book status Collected/Partial/Non Collected/Lost with leaf selection, extension days, G1/G2 commission + allowance settlement (including custom commission plans, zero-allowance note), advance/balance computation, bank/book verification timestamps, bill note, cash/voucher hand-in, receipt/customer collection integration, permission letter (attach + PIN + Done) in archive, bill history date/type filters and export/print/share, category facts for reports.

### Payments (`v212.tsx` → `PaymentsV212`)
- done: profile/people receive/pay with cash+voucher, sheet.
- missing: name autocomplete, available balance display per direction, reversal UI, print/export of payment sheet, duplicate/confirmation flow.

### Voucher (`v212.tsx` → `VoucherV212`)
- done: cash→voucher conversion, history.
- missing: voucher pay/receive directions and draft voucher controller from HTML (`v181`), partner allocation, print.

### Digital Receipts (`digital.tsx` → `DigitalReceipts`)
- done: office book issue/return, receipt entry with leaf, print, balances, handover record.
- missing: handover **Pending → Done by Cashier** with cash posting only on Done (new requirement), handover history columns (allocated/paid/extra/bonus), digital bank report, book history with returned/balance/issued, receipt return, receipt words-in-words, book limit enforcement parity.

### Day Book (`v212.tsx` → `DayBookV212`)
- done: date range, payments/vouchers/handovers/bills.
- missing: digital handover rows filtered by Done, bank one/two columns, bill totals, export formats beyond CSV.

### Cash Book (`v212.tsx` → `CashBookV212`)
- done: opening and running balances.
- missing: bank columns, handover detail expansion, print.

### Handover (`v212.tsx` → `HandoverV212`)
- done: cash/voucher handover + balances.
- missing: bank one/two, cash/voucher advance and balance columns, date filter, report/print/export, validation parity with HTML `v100Hand`.

### Category (`v212.tsx` → `CategoryV212`)
- done: list of bills, filter by category/name.
- missing: real classification (C1–C5 / X / Uncategorized) using issue-date windows, allowance and remaining-books facts; category tabs; uncategorized totals; reason column parity.

### Status (`v212.tsx` → `StatusV212`)
- done: search, filter, archive/reactivate.
- missing: inline editable table (name/mobile/place/district/department/status), bulk update, archive date handling, print/export parity.

### Reports (`ui.tsx` → `Reports`, `v212.tsx` → `V212Reports`)
- done: 19 report types, bill summary, geography, last bill.
- missing: 24-type HTML list (All Report, Full Address, Full Address & Proof, Department/Category × Issued Book/Box/Collection), per-report filters (department, category, date, serial, type), sheet action toolbar (print/share/PDF/XLSX/DOCX/convert), photo reports, archive bill, day book/trash reports.

### Special Note (`ui.tsx` → `Notes`)
- done: office/profile notes, date filter, inline edit/delete.
- missing: HTML sub-tabs/print/share parity.

### Resources (`resources.tsx`)
- done: three kinds, qty or PDF, search, edit/delete, open/print, complete report.
- missing: exact HTML grid styling/report toolbar parity (mostly cosmetic).

### Search (`ui.tsx` → `Search`)
- done: locations, book number, leaf number using API.
- missing: dependent location structure (Country→State→District→Local type→Local body→PIN→Ward→Area) with live suggestions and per-field profile hits; box-number search mode for office boxes; alias normalization (Calicut→Kozhikode).

### Cross-cutting
- missing: address hierarchy data/suggestions (new requirement: Kerala, Karnataka, Tamil Nadu, Country→Area).
- missing: full mobile responsiveness (tables, forms, nav, dialogs, print).
- missing: department-based access (Admin/Management full access) — new requirement.
- missing: sheet action toolbar (print/share/PDF/XLSX/DOCX/convert) used by every HTML report.

## Phases

1. **New requirements (this pass)**
   - Digital handover Pending → Done by Cashier; post cash/bank to accounts only on Done; zero/below-zero guard.
   - Admin + Management departments seeded; users whose profile belongs to those departments get full access; user assignment allows those profiles.
   - Dependent address suggestions in Profile (personal + work) and Search.
   - Responsive CSS.

2. **Bill + Profile parity** (highest business impact)
   - Bill drafts/pending, book statuses/leaf selection, commission/allowance settlement, advance/balance, verification, note, archive/permission letter, history filters, exports.
   - Profile proofs/photo, department dropdown, periods, customer sheet + handover, collection tracking, box sub-tabs.

3. **Accounts + Reports parity**
   - Handover columns/advances/reports, cash/day book bank columns, report type coverage + filters, category classification, status editable table.

4. **Inventory + Digital parity**
   - Serial ledgers, partial leaves, admin trash/archive, box purchase/condition flows, digital receipt return/bank reports.

5. **Export/share polish**
   - Sheet action toolbar (print, share, PDF, XLSX, DOCX), print layouts, and mobile print.
