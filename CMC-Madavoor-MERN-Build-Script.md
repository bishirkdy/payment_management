# CMC MADAVOOR — Accounts And Receipt Management
## Complete MERN implementation prompt for an AI coding agent

Build a working application from the supplied newer Gemini HTML prototype. Treat `Pasted text(20261129-164015).txt` as the primary functional and visual reference, not the older seven-tab prototype. Rebuild the application natively in React; do not embed the original HTML in an iframe or retain its global DOM manipulation/localStorage database. Implement, run and test the project, not merely a plan. Preserve the ten-module navigation and labels below.

## 1. Technology and architecture
- React + Vite + TypeScript, Tailwind CSS installed locally, React Router, TanStack Query for server state, React Hook Form and Zod for forms.
- Node.js + Express + TypeScript, MongoDB + Mongoose, REST API under `/api/v1`.
- Modular monolith: routes → controllers → services → models/repositories. Centralized error handling, validation, authentication and authorization middleware.
- Use integer paise for currency, integer basis points for commission rates; define rounding once on the server. Dates of transactions use YYYY-MM-DD in Asia/Kolkata; timestamps use UTC.
- MongoDB is the source of truth. Use replica-set transactions for multi-document changes, idempotency keys for financial/inventory writes, unique indexes and optimistic concurrency. Never trust client-computed totals.
- Proposed security additions: JWT access tokens, rotating refresh tokens in secure HttpOnly cookies, password hashing, Admin/Accountant/Viewer permissions, audit logging and server-side authorization for salary details. No public registration or hardcoded credentials. Create initial admin from environment variables via seed command.

## 2. Project setup
```text
cmc-madavoor/
  client/src/{app,components,features,lib,types,styles}/
  server/src/{config,middleware,modules,shared,app.ts,server.ts}/
  server/tests/
  reference/
  package.json
  server/src/init-db.ts
  .env.example
  README.md
```
Use npm workspaces; root scripts `dev`, `build`, `test`, `lint`, `seed`, `db:init`. Use MongoDB Community Server installed directly on the developer's machine, configured as a single-node replica set; do not use Docker or Compose. Supply an idempotent replica-set initialization command and document starting `mongod` locally. Provide `.env.example` containing MONGODB_URI, PORT, CLIENT_ORIGIN, JWT secrets, initial admin credentials placeholders. Document `npm ci`, environment setup, database initialization, seed, `npm run dev`, build and deployment. Include lockfile. No external paid services required. Copy the provided prototype into reference/ as a design reference only, excluding any real personal data when that prototype is available.

## 3. User interface
Brand: CMC MADAVOOR — Accounts And Receipt Management. White sticky header, CMC teal logo, Georgia brand heading, Inter body text, slate-100 background, teal-700 active tabs, rounded-2xl cards, subtle shadows and compact responsive forms. Show live date/time. Use horizontal scroll for navigation on mobile. Provide accessible labels, keyboard navigation, focus management, loading/error/empty states and non-blocking toast notifications. All module state is isolated; no stale profile input leakage. Use exact navigation order:
1. Overview
2. Profile
3. Book
4. Box
5. Bill
6. Payments
7. Voucher
8. Reports
9. Search
10. Special Note

## 4. Overview
Clickable dark-teal Hand Over card displays total and separate cash/voucher values. Four cards display Active Profiles, Books In-Hand, Boxes In-Hand, Pending Bills. Link each card to its corresponding module (Hand Over opens Voucher, as in prototype). Fetch one server-computed summary and invalidate on successful mutations.
Original formulas: cash = sum of Cash-method payments; voucher = receipts minus voucher payments; handOver = cash + voucher; active profiles = status Active; books in hand = Issued with holder; boxes in hand = sum of profile box balances; pending bills = max(0, issued books count minus saved bills count). The pending-bills formula is only a prototype heuristic; preserve it for parity and label accordingly until the owner defines a real outstanding-bill relationship. Hand Over is a summary, not a separate settlement entry feature in this version. Do not silently add cash deductions or bill-to-payment posting.

## 5. Profile
Case-insensitive autocomplete by name, mobile, place, PIN or work area; select explicit profile or New Blank Profile. New/clear resets every editable field, nested section and prior selection; default status Active. Save profile, show stable generated profile code and status, prevent accidental unsaved changes. Eight compact sub-heading buttons; only selected panel opens and Close/All Sub-Headings returns to grid.
- Personal Information: name required, house name, mobile, place, living local body type (Panchayat/Municipality/Corporation), local body name, landmark, PIN, district, state. Store mobile/PIN as strings.
- Work Information: country, state, district, local body type, local body/PKS name, department with inline Add, comma-separated work PINs and areas saved as trimmed deduplicated arrays, live filter chips. Seed Field Executive department.
- Salary Information: Field Executive only; General/Nercha/Yatheem/Box commission percentages and General Allowance INR. Locked banner with Set Field Executive action; enforce role and department rules on API, not merely CSS blur. Keep blank values distinct from zero when editing.
- Partner Ledger: date, Advance Given (+) or Advance Recovered (-), positive amount and note; balance = given minus recovered; show entries/history. Do not implicitly affect cash totals (prototype treats ledger independently).
- Book Records: last entry date and assigned-book movement history, including returned books. Use immutable events rather than losing history when holder cleared.
- Box & Collection: last date, returned, issued customer, balance in hand, paid, total; per-type quantities; quick Returned and Paid actions. Balance = max(0, issued - paid - returned). Validate new operations against available balance; migrated inconsistencies must be surfaced rather than silently erased. Define total display using issued quantities (proposed; verify with owner).
- Referral, Relief & Assets: referral text; dated relief entries with note, amount, product; assets with name, code, value; display history and permitted removal.
- Profile Status: Active, Archive, Closed, counts by status and explicit Apply Status; preserve linked data. Only Active profiles eligible for new issuance by default (proposed safeguard), allow returns/settlements for inactive profiles.

## 6. Book
Subtabs initially closed: Book Generate, Issue & Return, Stock & Balance.
Generate form: type General/Nercha/Yatheem/Box; serial/prefix (force Q for Box book type), start number, count 1–500, leaves/book, numbering PairedAB or Single. Live preview. Sequential produces prefix+start through prefix+(start+count-1). PairedAB produces ceil(count/2) pairs, each numeric index with A then B. Example 100 count → 50 pairs, 100 serials; odd 5 → 3 pairs, 6 serials (explicit preview). Leaves allocated consecutively from max existing leafEnd+1 or 1; each book gets inclusive range of requested length. Atomic sequence counter; unique serial identity (proposed unique type+bookNo, show type on ambiguous lookup); reject collisions atomically. New status Fresh.
Issue & Return: choose action Issued/Returned, holder, date, filter type and case-insensitive book search, multi-select/select all, Apply. Validate holder and eligible transitions on server. Issue Fresh or Returned to active profile; return only Issued by correct holder; clear current holder on return but retain prior holder in movement history. Atomic batch. Registry columns Book No., Type, Leaf Range, Status, Holder, Last Date, counts total/fresh/issued/returned. Do not allocate overlapping leaf ranges under concurrent generation.

## 7. Box
Subtabs initially closed: Box Create & Stock; Issue, Return & Balance. Built-in type Box, default serial Q (editable as prototype), start, count 1–500, PairedAB or Single, same generator and preview rules as Book. Create individual serial stock units with Fresh status. Registry shows stock and totals fresh/in-hand/damaged. Issue/Return: profile, action, box type, qty, date; record box issue ledger and update per-type profile balances. Source prototype does not reconcile quantity movements with individual serial stock; production implementation should require selection or deterministic allocation of available units and record those IDs, returning only units issued to the selected profile. Paid collections are separate events and must not be assumed to physically return stock without business confirmation. Document this distinction and test reconciliation. Keep physical stock and collection balance separately labeled.

## 8. Bill
Commission and Non-Commission modes, profile, date, bank/note. List currently assigned books with book number, type, leaf range, state Skip/Collected/Partial and amount. Default Skip and blank amount. Positive amount switches Skip to Collected as in prototype. Reset per-book draft when changing profile. Group amounts for non-skipped books in order General, Nercha, Yatheem, Box. For each category: collected = sum of selected amounts; rate = profile category commission in Commission mode, zero otherwise; commission = collected × rate / 100; net after commission = collected − commission; allowance = profile general allowance only on first category with positive collection in Commission mode, zero on others; final net = net after commission − allowance. Grand totals = sum of rows. Non-Commission mode has no allowance. Display all four rows, total collected and net payable. Prototype permits negative net if allowance exceeds collection; flag for confirmation rather than silently capping. Commission eligibility should follow Field Executive salary rule; reject unauthorized commission use or prompt for non-commission mode.
Example: General ₹1000 at 10%, Nercha ₹500 at 5%, allowance ₹100 → commission ₹125, net ₹1275; allowance applied once. Non-Commission net ₹1500.
Show live official receipt preview with brand, date/time, bill #, transaction date, profile, mode, bank/note and category table (Category, Rate, Collected, Comm., Net Comm., Allow., Net), followed by book and box snapshot lines Date/Returned/Balance/In-Hand. Save bill with atomic monotonic number, item-level details, commission and allowance snapshots, profile name and book/box snapshots; immutable historical print even if profile changes later. Source reconstitutes snapshots at print time; immutable snapshots are an intentional production improvement. Saving a bill does not automatically create payment, voucher or stock movement (source behavior). Print saved bills; replace destructive delete with audited void and retain bill number. Prevent empty/duplicate accidental bills; allow legitimate partial collections and do not impose an unverified leaf-level settlement rule.

## 9. Payments
Date, party/profile text (optional linked profile autocomplete), method Cash/Bank/UPI, positive amount. Show payment ledger and in-hand cash computed only from Cash entries. Bank/UPI remain visible but excluded from cash. Prototype treats these as incoming amounts despite label Payments; preserve this behavior and document. No automatic payment from saved bill. Audited correction/reversal as proposed safety improvement.

## 10. Voucher
Date, type Receipt (+) or Payment (-), particulars/party, positive amount. Ledger displays sign and running/aggregate voucher balance. Receipt increases and Payment reduces. Do not invent opening balances, cash interaction or separate hand-over workflows. Allow negative voucher balance only if owner policy permits; surface validation policy explicitly.

## 11. Reports
Show Commission and Non-Commission bill totals (net amounts) and counts. District, Living & Worked Area Filter: district matches residential or work district; living comma terms match place/PIN/local body/district, worked terms match work district/local body/work areas/work PINs. OR within each comma group; AND across nonempty groups; case insensitive. Show matching profiles. Last Generated Bill By: choose cutoff date, list profiles whose most recent bill date >= cutoff as Generated and others as Not Generated; show most recent date or Never, bill number where relevant. Sort and paginate results. Exclude void bills from totals (proposed). Do not add the older prototype's 16 report types unless requested.

## 12. Search
Live top showcase banner and match count. Three mode cards: Locations & Areas, Book Number Lookup, Leaf Number Lookup. No active result panel until mode selected. Locations: extract unique case-insensitive stored location labels/PINs from residential and work fields, show related profile counts, live text filter, clicking label narrows profiles. Book number: case-insensitive substring and show book details/status/holder/leaf range. Leaf number: exact integer inside inclusive leaf range or inclusive overlapping range query, e.g. 100-150 (normalize reversed endpoints). Return book and related profile details, allow opening Profile. Never treat user text as executable regex; escape or use indexed normalized searches.

## 13. Special Note
Date selector and + New Note. Date-grouped notes, newest date first, timestamp per line, inline editable text and delete. Press Enter creates another blank note and focuses it. Persist changes with debounced PATCH and flush on blur/navigation; show save status/error. Avoid stale response overwrites. No cross-module data loss.

## 14. Printing, exports and sharing
Reusable official receipt component and print-only CSS; hide app shell while printing. Share modal with preview, WhatsApp text, Gmail compose text, native share (feature detect), Download, Copy Summary Text and Print Document. User triggers external sharing; no automatic sending; native fallback copy/download. Produce actual CSV/XLSX and DOCX when labeled as such, optional PDF via server or print-to-PDF. Original Excel/Word exports are CSV/HTML masquerading as document formats, so improve transparently. Escape spreadsheet formula injection, encode share URLs, avoid leaking salary/personal information without authorization. Preserve receipt brand and saved data. No unsupported file attachment claims for Gmail or WhatsApp links.

## 15. Data model (proposed normalized collections)
All mutable docs timestamps, createdBy/updatedBy as applicable, version. Use ObjectId references, indexed normalized search fields, positive quantity validation and enum checks.
- users: email unique, passwordHash, role, active; refreshTokens hashed/revocable.
- departments: name, normalizedName unique.
- profiles: unique code; personal/work fields as above; departmentId, status, referral; salary fields (commission basis points, allowance paise) protected by API projection. No unbounded embedded ledger arrays.
- partnerLedgerEntries: profileId, date, type, amountPaise, note.
- reliefEntries: profileId, date, note, amountPaise, product; assets: profileId, name, code, valuePaise.
- books: type, prefix, bookNo, leafStart, leafEnd, status, holderId nullable, issueDate, updatedDate; unique(type,bookNo), index holderId/status, leaf range search indexes.
- bookMovements: bookId, action, fromHolderId, toHolderId, date, actor, batchId.
- boxStock: boxNo unique, type, status, holderId; boxMovements: profileId, action Issue/Return/Paid, boxType, qty, date, unitIds as applicable. Collection summaries aggregate events (avoid duplicate counter writes).
- bills: billNo unique, profileId, personNameSnapshot, date, mode, bankNote, items [{bookId, bookNo, type, leafStart, leafEnd, collectionMode, amountPaise}], categoryRows, collectedPaise, netAmountPaise, bookSnapshot, boxSnapshot, void metadata.
- payments: date, party, profileId optional, method, amountPaise, reversal metadata.
- vouchers: date, type, party, profileId optional, amountPaise, reversal metadata.
- specialNotes: date, text, timestamps, author.
- counters: key unique, nextValue; auditLogs: actor, entity, action, timestamp, reason, sanitized changes; idempotency records for retry-safe writes.
Use indexes for profile search/status, chronological histories, report dates, bill profile+date, book/box holder. Preserve source terminology in UI, use typed DTOs in code.

## 16. API contract
All routes below relative to /api/v1. Return JSON `{data, meta}` and errors `{error:{code,message,fieldErrors}}`; status 400/401/403/404/409/422/500 as appropriate. Lists support pagination, sorting and explicit allowed filters. Enforce authorization for every endpoint and field.
```text
POST /auth/login, /auth/refresh, /auth/logout, /auth/change-password
GET /auth/me
GET /overview
GET,POST /profiles
GET,PATCH /profiles/:id
PATCH /profiles/:id/status
GET,POST /departments
GET,POST /profiles/:id/partner-ledger
GET,POST /profiles/:id/reliefs
GET,POST /profiles/:id/assets
GET /profiles/:id/book-history
GET /profiles/:id/box-history
GET /profiles/:id/box-summary
GET /books
POST /books/generate/preview
POST /books/generate
POST /books/issue
POST /books/return
GET /boxes
POST /boxes/generate/preview
POST /boxes/generate
POST /boxes/issue
POST /boxes/return
POST /boxes/paid
GET /boxes/movements
GET,POST /bills
POST /bills/preview
GET /bills/:id
POST /bills/:id/void
GET /bills/:id/export?format=pdf|xlsx|docx|csv
GET,POST /payments
POST /payments/:id/reverse
GET,POST /vouchers
POST /vouchers/:id/reverse
GET /reports/bill-summary
GET /reports/geography
GET /reports/last-bill?cutoff=YYYY-MM-DD
GET /search/locations
GET /search/books?q=...
GET /search/leaves?q=...
GET,POST /special-notes
PATCH,DELETE /special-notes/:id
GET /health
```
Add audited correction endpoints for profile sub-ledgers where authorized. Define OpenAPI contract or equivalent README examples. Bill preview and save call same pure calculation service; save recomputes with authoritative rates and checks versions. Never accept client-supplied totals or actor IDs.

## 17. Migration, security and integrity
Prototype stores state in browser localStorage; support optional admin JSON import of profiles, departments, books, boxStock, boxIssues, bills, payments, vouchers and specialNotes, map legacy IDs to ObjectIds and validate references, duplicate serials, monetary conversion, counter high-water marks and mismatches. Dry-run report first; import transactional or staged with rollback. Do not import UI-only state. Original source says Offline Ready but a MongoDB-backed app is not automatically offline capable; initial release is online-first. Optional offline drafts only, no offline financial posting unless explicit synchronization/conflict design is approved. Clear All Data must be disabled in production by default; development reset requires admin, typed confirmation and explicit environment flag. Backups/restore documented. Validate lengths/types, prevent NoSQL injection, CORS allowlist, rate limit auth, HTTPS, secure headers, no sensitive logs. Avoid raw HTML injection. Never include real credentials or personal records in seed.

## 18. Implementation order and acceptance tests
1. Scaffold and configure, connect MongoDB, implement auth, common layout and routes.
2. Profiles and all eight panels, departments and histories.
3. Serial generation, leaf allocation, stock movement services with transactions.
4. Bill calculation, saved receipts, payments, vouchers and overview.
5. Reports, search, notes, export/share and responsive polish.
6. Test server services and APIs (Vitest/Supertest with replica-set test DB), frontend interaction tests and Playwright end-to-end flows. Run lint, typecheck, build and tests; report actual outcomes.

Required tests: blank profile after editing existing one; case-insensitive search; salary inaccessible to unauthorized users/non-Field Executive; advance 1000−300=700; paired count 100 yields 100 serials, odd count 5 yields 6; non-overlapping leaf ranges under concurrent requests; duplicate serial rejection; atomic multi-book issue/return; preserved returned history; box return/paid cannot exceed available collection quantities; stock never negative; bill example above and allowance only once; noncommission no deductions; concurrent bill numbers unique; saved historical receipt unaffected by profile edit; Cash ₹1000 and Bank ₹500, voucher receipt ₹300 and payment ₹100 → cash ₹1000, voucher ₹200, hand over ₹1200; geography OR/AND semantics; cutoff boundary equality; leaf exact/range endpoints; notes inline persistence and Enter action; export valid files and mobile layout; unauthorized reset rejected; no localStorage as database.

## 19. Delivery instructions
Generate all runnable files, no TODO placeholders for core functionality, no mock-only screens. Include setup README, env examples, sample synthetic data, API examples, tests, and a short decision log of intentional deviations from prototype. Identify unresolved policy choices (negative bill/voucher balance, physical box allocation versus paid collection, pending bill metric, exact profile code format, collection total semantics, offline support) rather than silently invent accounting behavior. Implement explicit conservative defaults documented above where needed. Do not claim successful tests unless actually run. If implementing within an existing repository, inspect it before changes, preserve unrelated files and avoid destructive actions.
