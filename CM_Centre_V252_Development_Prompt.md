# CM Centre V252 — Complete Software Development and Functional Verification

## 1. Primary Objective
Use the attached `CM_Centre_V252_test.zip` as the primary and authoritative source for CM Memorial Centre Madavoor — Accounts and Receipt Management Software. Continue development from this version. Do not rebuild from scratch. Strictly preserve the software concept, purpose, visual design, navigation hierarchy, tabs, sub-tabs, headings, colours, fonts, layouts, workflows, business logic, accounting calculations, Profile/People/Book/Box/Customer relationships, existing data, transaction history, reports and all features from the beginning through V252. Do not unnecessarily remove, rename, relocate or redesign anything.

## 2. Complete Source Code Analysis
Extract the ZIP and examine all HTML, CSS and JavaScript, including version-specific patches, overrides, event handlers and calculations. Determine effective final behaviour. Classify every requirement as working, incomplete, incorrect or missing. Preserve working features; repair incorrect or incomplete implementations and add only required missing functionality. Avoid duplicate functions and conflicting logic.

## 3. Preserve the Complete Existing Software Structure
Retain Overview; Contacts (Profile, People); Inventory (Book, Box); Transactions (Bill, Payments, Voucher, Digital Receipts); Accounts (Day Book, Cash Book, Handover); Management (Category, Status, Reports, Special Note); Resources; Search. Preserve every existing subsection, field, button, filter, report, calculation and workflow.

## 4. Active, Archive and Reactivate
- Never permanently delete archived profiles; retain their identity and original history.
- Allow archived profiles to complete existing pending transactions, returns, collections and settlements, but prohibit new Book and Box issues.
- Reactivation must create a new profile linked to the original archived profile.
- Transfer only unresolved books, boxes, customers, pending transactions and outstanding balances, preserving original issue and transaction dates.
- Completed transactions remain with the original profile. Do not duplicate outstanding balances. Maintain complete reactivation and transfer history.

## 5. Office Box Automatic Serial Number
Provide Serial Settings inside Profile → Box exclusively for Office Department profiles. Only Admin may configure the starting serial for each Office Profile. For example L1 must continue L2, L3, L4, L5 automatically. Each Office Profile has its own sequence, shared across all Box Types. Prevent duplicate numbers. Office Boxes cannot be issued without valid numbers. Field Executive Boxes remain unnumbered. Preserve assigned and retired number history.

## 6. Complete Box Transfer and Replacement System
Maintain separate Customers and Collection sections. Customers includes Creation, Issue, Return and Transfer. Collection includes Entry, History and Transfer.

### A. Collection Transfer
Identify customers by Box Number, Name, Mobile Number or address. Credit the original responsible profile and display the transaction in the collecting profile's history. Distinguish Office Box and Field Executive Box using appropriate labels and colours. Never double-count collections. Collection-only transactions must not change ownership, numbers or stock.

### B. Office-to-Office Transfer
- Returned numbered boxes enter receiving Office In Hand Transfer Stock.
- Retire the original active number, preserving history. Record type and Fresh/Medium/Used condition.
- Block issue until a valid new number is assigned. Suggest the receiving profile's next serial; on confirmation move to regular stock.
- If a replacement is issued, transfer the customer to the receiving Office. Display Transferred — Other Office in the original history. Preserve previous collections and transactions.

### C. Office-to-Field Executive Transfer
Show collections in the Field Executive history labelled Office Box and in the original Office collection records without duplicating organisation-wide income. When the Field Executive receives the physical box and issues a replacement, retire the original number, transfer the customer to the Field Executive, record the returned box as unnumbered stock by type and condition, record the replacement under the Field Executive customer issue records and preserve original Office history.

### D. Field Executive-to-Office Transfer
Identify customers by name, mobile or address. Credit the original Field Executive and show the receiving Office in relevant histories.
- Return only: add the returned box to receiving Office In Hand Transfer Stock; show the customer as having no active box under the original Field Executive; assign a new Office serial before issue.
- Replacement: move the returned physical box into Office stock; transfer the outgoing Office Box serial to the returned box; record the outgoing replacement as an unnumbered Field Executive Box. Keep the customer under the original Field Executive; do not create a duplicate Office customer. Preserve total box counts for both profiles in a one-for-one exchange while updating type and condition quantities.

### E. Transfer History and Reports
Record transaction date, customer name, mobile, address, original and receiving profiles, original and new box numbers, type, condition, collection amount, collection-only, return-only, replacement, customer transfer and In Hand Transfer Stock. Provide reports in Profile → Box and Inventory → Box. Management → Reports → Box must access the relevant reporting interface. Never permanently delete historical numbers or transactions.

## 7. Pending Bill Date and Overdue Recalculation
When reopening a pending bill on a later date, update to the current billing date; recalculate overdue days, allowance, category and affected financial amounts; revalidate book and bank information before saving. Pending bills must not post completed financial or inventory transactions. Never change completed historical bill dates.

## 8. Field Bill Debt and Book Issue Restrictions
Eligibility depends on current Field Bill payment shortfall, not previous outstanding balance. Calculate current required payment from Net Amount minus applicable Bank Amount and any valid advance adjustment under existing settlement rules. Previous debt alone must not block issue if the current bill is fully settled.

Examples: Net ₹1,000, bank ₹0, previous debt ₹2,000, cash ₹995: block. Cash ₹1,000 or more: allow despite previous debt. Net ₹1,000 and bank ₹200: required payment ₹800 before any applicable advance adjustment.

Even ₹1 of unpaid current required payment must automatically block Book Issue, cut applicable allowance, assign CX Category and update affected financial calculations, category records and reports. Avoid circular or inconsistent debt calculations after allowance recalculation.

## 9. Debt Permission Letter
Provide a paperclip attachment option on every completed Field Bill in Bill History. Authorised users can attach and preview a Debt Permission Letter and confirm with Done. Only a valid confirmed attachment removes the corresponding Book Issue restriction. It must not cancel debt, restore allowance, remove CX or alter completed financial history. Completed Bill History permits only authorised attachment and archive operations, not ordinary editing.

Management → Reports → Debt Permission Letter must include Profile Name, Bill Number, Bill Date, Debt Amount, Attached Letter, Attachment Date, Confirmation Status, Name Search, Date Filter, All Records, Print, Share and Export.

## 10. Cashier Handover Confirmation
All handovers, including Profile, Office, Field Executive, Admin, Management and Digital Receipt handovers, require authorised receiving Cashier confirmation. Submission creates Pending status. Only that Cashier may mark Done. Credit the Cashier's available balance only after confirmation. Prevent duplicate confirmation, duplicate cash posting and unauthorised self-confirmation. Maintain Cash, Voucher, Bank, Advance, Shortfall and Balance calculations. Internal transfers are not additional organisation-wide income.

## 11. Individual User Accounts and Department Permissions
Provide individual accounts linked to profiles. Add Admin and Management under Profile → Work Information → Department; both have complete software access. Other users have access according to department and authorised responsibilities. Cashier confirmation remains restricted to the authorised Cashier despite broad access elsewhere. Implement genuine authentication and server-side authorisation for production; browser-only controls are not secure permissions.

## 12. Interconnected Indian Address System
Preserve existing address design. Country → State → District → Local Body Type → Local Body Name → Ward / Division → PIN Code → Areas. India only; comprehensive verified Kerala, Karnataka and Tamil Nadu coverage mandatory. Each field suggests relevant values based on preceding selections. Areas correspond to selected ward/division; PIN codes correspond to actual postal coverage. Support many-to-many ward/PIN relationships. Apply to Personal Information, Work Information, Father's Address, Customer Address, Location Search, Area Search and relevant reports. Use verified administrative and postal datasets; never fabricate records or claim unverified coverage.

## 13. Reports, Sharing and Export
Preserve all existing reports. Box Transfer and Debt Permission Letter reports support Name Search, Date Range, Profile Filter, Department Filter, relevant Type/Status Filters, All Records, Print, WhatsApp Share, PDF, Excel and Word export. Export actual filtered records and totals as genuine readable files. Preserve Malayalam/English text, Indian currency and existing dates. Use native sharing where supported and reliable fallback otherwise.

## 14. Fully Responsive Design
Support mobile and desktop without changing visual identity, concept or navigation. All menus, forms, tables, cards, buttons, reports, attachments and suggestions must adapt. Never hide essential mobile functionality. Prevent overlap, clipped menus, unreadable text and unnecessary page-level horizontal scrolling. Preserve professional appearance.

## 15. Technical and Data Integrity Requirements
Preserve valid data, transaction history, saved-record compatibility, original IDs and historical references. Provide safe migrations. No startup resets, duplicate records or financial postings. Synchronise financial, inventory and customer records. Avoid unnecessary dependencies and duplicate code; share calculation and validation functions. Failed transactions must not leave partial updates. If production requires MERN, use React, Node.js, Express and MongoDB while preserving exact functional concept, design and structure. Migration is not an excuse to redesign.

## 16. Complete Functional Testing
Test every existing and new feature: Active/Archive/Reactivate; Office serial generation and duplicate prevention; collection-only and return-only transfers; all Office and Field Executive replacements; stock reconciliation; pending bill dates and overdue recalculation; current Field Bill debt restrictions; allowance cut and CX; permission attachment and issue release; Cashier confirmation; individual permissions; address filtering; report generation, print, share and export; mobile/desktop responsiveness; saved data compatibility; financial and inventory consistency. JavaScript syntax validation alone is insufficient.

## 17. Final Delivery
Deliver complete updated software, not merely a patch, explanation, sample or plan. Provide complete HTML testing version where supported, complete ZIP, complete production project source if implementing MERN, setup and execution instructions, implemented changes, functional test results and explicit remaining limitations or unverified features. Include all original functionality through V252 plus required corrections. Omit no existing module. Do not change concept, design, structure, terminology or business logic except as explicitly required. Do not claim completion until implementation and verification are complete.

**Final instruction: Preserve the original software. Complete the missing functionality. Correct existing errors. Test the entire system. Deliver the complete working software.**
