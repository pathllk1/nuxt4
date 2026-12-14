# Architecture & Implementation Plan: Dynamic Quotation & Estimate Sub-Module

> **Purpose:** Design a dedicated ERP sub-module for **Quotations, Estimates, Rate Schedules, and Commercial Proposals** with **pure dynamic body content** (supporting everything from hierarchical multi-item assemblies to custom multi-column rate matrices, narrative specs, and Word/Excel workflows) while preserving ERP numbering, revisions, templates, client tracking, and clean conversion boundaries.

---

## 1. Executive Summary & Architectural Principle

Standard invoice grids (`Qty × Rate = Amount`) break down for real-world quotations and estimates:

1. **Hierarchical Assembly Quotes (e.g., Panel Boards):**
   - `Item 1: Main LT Panel Description` acts as a **header/group row** with **no Qty, no Rate, no Amount**.
   - Nested sub-items `a, b, c, d...` carry individual Qty, Rate, Amount (or roll up to an optional group subtotal).
   - `Item 2`, `Item 3` repeat independently.
2. **Matrix / Rate-Only Estimates (e.g., Motor Winding Rate Card):**
   - Completely custom columns: `Col A: Motor Size & Description | Col B: 700 RPM Price | Col C: 1400 RPM Price | Col D: 2800 RPM Price`.
   - **No Qty, no Amount, no Grand Total summary box.**
3. **Hybrid Proposals & Tenders:**
   - Cover letter, Scope of Work, Technical Specifications, Diagrams/Images, Payment Milestones, Exclusions, Optional Add-ons, and Terms & Conditions alongside one or more pricing tables.

### Core Design Rule: **Structured ERP Envelope + Pure Dynamic Document AST**

| Layer | Responsibility | Fixed or Dynamic? |
| :--- | :--- | :--- |
| **ERP Envelope** | Firm/Branch letterhead, Document Kind, FY Auto-Numbering, Revisions (`Rev 0, 1, 2...`), Party/Lead link, Status lifecycle, Internal Margin/Follow-up notes, Audit trail | **Fixed & Queryable** (MongoDB) |
| **Document Body** | Narrative prose, nested lists (`1.` → `a, b, c`), custom multi-column tables, merged cells, section header rows, images, page breaks, optional formulas | **100% Pure Dynamic** (TipTap / ProseMirror JSON AST) |
| **Commercial Summary** | Taxable Subtotal / GST / Grand Total box | **Optional & Toggleable** (OFF by default for rate matrices; ON when needed) |
| **ERP Posting** | GL / Sub-Ledger / Stock Register | **Zero Impact** until explicitly converted to Proforma, Sales Invoice, or Work Order |

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
    UI["Quotation Workspace (/quotations)"] --> Envelope["ERP Envelope Form (No., Rev, Party/Lead, Validity, Status)"]
    UI --> Editor["Dynamic Document Canvas (TipTap / ProseMirror JSON)"]
    Editor --> Tools["Dynamic Table Controls (+Col, Merge, Row Math, @Stock, Excel Paste/Import)"]
    Editor --> AI["Optional BYOK AI Structuring (RFP/Notes -> Tables & Lists)"]
    Envelope --> API["Nuxt Server API (/api/quotations/*)"]
    Editor --> API
    API --> DB[("MongoDB: Quotation, QuotationRevision, QuotationTemplate, QuotationSequence")]
    API --> ExportPDF["pdfmake + DejaVuSans -> PDF Buffer"]
    API --> ExportDOCX["docx -> Editable MS Word (.docx)"]
    API --> ExportXLSX["exceljs -> Formula Excel (.xlsx)"]
    API --> Email["EmailDocumentModal Dispatch"]
    API --> Convert["Explicit Conversion -> Proforma / Sales Invoice / Work Order"]
```

---

## 3. Sub-Module Boundaries & Navigation Placement

Create a **dedicated sub-module** rather than overloading [sales/new.vue](file:///c:/PROJECT/android/flutter_application_1/nuxt4/app/pages/accounting/sales/new.vue) or `Bill`:

- **Why separate from `Bill` (`SALES` / `PROFORMA`):**
  - `Bill` is built for strict accounting line items, GST splits, and ledger/inventory parity.
  - Quotations require **unconstrained document schemas**, **revision history**, **unregistered lead/prospect support** (before creating a formal `Sundry Debtors` ledger account), and **non-numeric rate schedules**.
- **Proposed UI Routes:**
  - `/quotations` — Dashboard & Registry (status pipeline, search, filters by Customer/Status/Date, quick Revise/Clone/Export/Convert actions)
  - `/quotations/new` — Dynamic Quotation & Estimate Builder
  - `/quotations/[id]` — View / Edit / Revision Comparison / Export / Convert
  - `/quotations/templates` — Reusable Document Templates & Snippet/Clause Library

---

## 4. Data Model Design (MongoDB / Mongoose)

### 4.1 `Quotation` (`server/models/Quotation.ts`)

```ts
export type QuotationKind = 'QUOTATION' | 'ESTIMATE' | 'RATE_SCHEDULE' | 'PROPOSAL';
export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'REVISED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CONVERTED';

export interface IQuotation {
  firm_id: string;                 // Multi-tenant firm scoping
  quotation_no: string;            // e.g. QT/2026-27/0001 or EST/2026-27/0001
  revision_no: number;             // 0, 1, 2...
  doc_kind: QuotationKind;
  status: QuotationStatus;

  issue_date: string;              // YYYY-MM-DD (IST)
  valid_until?: string;            // YYYY-MM-DD
  subject: string;                 // e.g. "LT Panel Board Supply & Installation"
  reference?: string;              // Customer RFQ / Enquiry No.

  // Supports both existing ERP Party AND unregistered prospects/leads
  party_id?: string;               // Optional ref to Party._id
  customer_snapshot: {
    name: string;
    company?: string;
    attention?: string;            // "Kind Attn: Mr. Sharma"
    email?: string;
    phone?: string;
    gstin?: string;
    address?: string;
    state?: string;
  };
  firm_gstin?: string;             // Selected firm branch letterhead

  // Pure Dynamic Body (ProseMirror / TipTap JSON AST)
  body_mode: 'DYNAMIC_DOC' | 'EXTERNAL_FILE';
  body_doc: Record<string, any>;   // Validated ProseMirror JSON document

  // Optional Commercial Summary (completely disabled for Rate Matrices)
  summary_config: {
    enabled: boolean;              // false for rate-only quotes
    currency: string;              // default 'INR'
    show_gst_breakdown: boolean;
    gst_mode: 'intra-state' | 'inter-state' | 'inclusive' | 'none';
    subtotal_override?: number | null;
    tax_amount?: number | null;
    grand_total?: number | null;
    amount_in_words?: boolean;
  };

  // Optional External MS Word / Excel / PDF attachment mode
  external_attachment?: {
    filename: string;
    mime_type: string;
    storage_key: string;
    size_bytes: number;
  };

  // Internal ERP-only tracking (never printed on client PDF/DOCX)
  internal_notes?: string;
  estimated_cost?: number;
  estimated_margin_pct?: number;

  // Traceability when accepted & converted
  converted_refs?: {
    target_type: 'PROFORMA' | 'SALES' | 'WORK_ORDER';
    target_id: string;
    target_no?: string;
    converted_at: Date;
    converted_by: string;
  }[];

  created_by: string;
  updated_by?: string;
  created_at: Date;
  updated_at: Date;
}
```

### 4.2 `QuotationRevision` (`server/models/QuotationRevision.ts`)

Stores an immutable snapshot whenever a quotation is **Marked Sent** or **Revised** (`Rev 0` → `Rev 1` → `Rev 2`):
- `firm_id`, `quotation_id`, `quotation_no`, `revision_no`
- `subject`, `customer_snapshot`, `body_doc`, `summary_config`
- `change_note` (e.g., *"Revised 1400 RPM rate and updated delivery to 3 weeks"*)
- `created_by`, `created_at`

### 4.3 `QuotationTemplate` (`server/models/QuotationTemplate.ts`)

Stores both **Full Quotation Templates** and **Reusable Section Snippets** (e.g. a Motor Winding table block or Standard Terms & Conditions):
- `firm_id`, `name`, `category` (`'PANEL_BOQ' | 'RATE_MATRIX' | 'SERVICE_PROPOSAL' | 'TERMS_SNIPPET' | 'GENERAL'`)
- `scope`: `'FULL_DOC' | 'SNIPPET'`
- `doc_kind`, `body_doc`, `summary_config`
- `created_by`, `updated_at`

### 4.4 `QuotationSequence` (`server/models/QuotationSequence.ts`)

Mirrors [BillSequence.ts](file:///c:/PROJECT/android/flutter_application_1/nuxt4/server/models/BillSequence.ts) for atomic FY-scoped numbering:
- Compound unique index `{ firm_id, doc_kind, financial_year }`
- Prefixes: `QT/2026-27/0001` (Quotation), `EST/2026-27/0001` (Estimate), `RS/2026-27/0001` (Rate Schedule), `PROP/2026-27/0001` (Proposal)

---

## 5. Pure Dynamic Body Design (Word + Excel Capabilities)

### 5.1 Why ProseMirror / TipTap JSON Instead of Raw `contentEditable`

Your existing [TextStudioModal.vue](file:///c:/PROJECT/android/flutter_application_1/nuxt4/app/components/tools/TextStudioModal.vue) uses raw `contentEditable` + `localStorage`. For production quotations, **TipTap** (MIT core packages) storing **structured ProseMirror JSON** solves four major pain points cleanly:

1. **Clean MS Excel & MS Word Paste:** ProseMirror's schema normalizes pasted Word/Excel HTML tables directly into clean `table` / `tableRow` / `tableHeader` / `tableCell` nodes—stripping broken Word XML styles while keeping rows, columns, `colspan`, `rowspan`, and bold/list formatting.
2. **Arbitrary Table Layouts:**
   - **Merge Cells (`colspan` / `rowspan`):** Example 1's `"Item 1. Panel Board Description"` can span all columns cleanly, or occupy column 1 with empty numeric cells.
   - **Arbitrary Columns:** Example 2 (`Motor Size & Desc | 700 RPM Price | 1400 RPM Price | 2800 RPM Price`) works natively with custom column widths, text/right numeric alignment, and zero forced schema fields.
3. **Deterministic Multi-Format Export:** One clean JSON AST converts cleanly into:
   - `pdfmake` DocDefinition (PDF)
   - `docx` Paragraphs & Tables (Word)
   - `exceljs` Worksheets (Excel)
4. **Strict XSS Safety:** Server validates & stores strict AST JSON—never raw `<script>` / `on*` event HTML.

### 5.2 Dynamic Table Superpowers (Optional, Never Mandatory)

Each table node inside the editor can support custom `attrs` (`tableMode`, `autoNumber`, `showTotalRow`, `columnRoles`):

| Feature | How It Works | Behavior for Rate Cards vs BOQs |
| :--- | :--- | :--- |
| **Plain / Matrix Table (Default)** | Arbitrary columns, merged header rows, custom alignments (`left`, `center`, `right`). | **Zero math enforced.** Ideal for Motor Winding RPM price tables or Technical Specs. |
| **Optional Auto-Calc Mode** | User optionally tags columns in a specific table (`qtyCol`, `rateCol`, `amountCol`, `discCol`) via table toolbar. | Whenever Qty or Rate edits in a data row, Amount auto-calculates. Header/group rows with blank Qty/Rate remain **untouched**! |
| **Optional Footer Sum Row** | User clicks `Add Total Row` on any numeric column(s) in a table. | Inserts/updates a bottom summary row summing numeric values above it (ignoring text/blank rows). |
| **Catalog Stock Quick-Insert (`F2`)** | Inside any table cell, press `F2` (or click `Insert Stock`) to pick from `StockReg`. | Populates the cell/row with Item Name, HSN, UOM, and Rate without hard-linking to inventory stock deductions. |
| **Optional Summary Rollup** | When `summary_config.enabled = true`, user can link table totals or enter manual/subtotal override + GST. | Useful for formal commercial BOQs; stays hidden on rate schedules. |

### 5.3 Example Representation of User's Two Cases

- **Example 1 (Panel Board Quote):**
  - Paragraph / Heading: *"Sub: Quotation for Supply & Testing of LT Distribution Panels"*
  - Table (`5 columns`: `# | Description | Qty | Unit | Rate | Amount` — or `Description | Qty | Rate | Amount`):
    - Row 1 (Group Header): `Item 1.` | **`Main LT PCC Panel (415V, 3-Phase, 1600A)`** *(merged or blank Qty/Rate/Amount)*
    - Row 2: `a.` | `1600A 4P ACB Incoming Feeder` | `1` | `45,000` | `45,000`
    - Row 3: `b.` | `400A MCCB Outgoing Feeders` | `4` | `12,500` | `50,000`
    - Row 4 (Group Header): `Item 2.` | **`APFC Capacitor Bank Panel (150 KVAR)`** *(no Qty/Rate/Amount)*
    - ...
  - Nested Bullet/Numbered List: *Terms & Conditions* (inserted from saved Snippet).
  - Commercial Summary Box: **ON** (Subtotal + GST 18% + Grand Total).

- **Example 2 (Motor Winding Rate Estimate):**
  - Paragraph: *"Rate Estimate for 3-Phase Induction Motor Rewinding (Class F Insulation)"*
  - Table (`4 columns`, **Plain Matrix Mode**):
    - Header: `Motor Size & Description | 700 RPM Price | 1400 RPM Price | 2800 RPM Price`
    - Row 1: `1 HP – 3 HP Squirrel Cage` | `₹ 2,400` | `₹ 2,100` | `₹ 1,950`
    - Row 2: `5 HP – 10 HP TEFC` | `₹ 4,800` | `₹ 4,200` | `₹ 3,900`
  - Notes: *"Rates exclude bearing replacement & shaft machining."*
  - Commercial Summary Box: **OFF** (no Qty, no Amount, no Grand Total).

---

## 6. Document Export, Excel Import & Email Pipeline

Reuse libraries already installed in [package.json](file:///c:/PROJECT/android/flutter_application_1/nuxt4/package.json) (`pdfmake`, `docx`, `exceljs`) with zero paid external APIs:

### 6.1 PDF Generator (`server/utils/quotations/quotation-pdf.ts`)
- Uses `createPdfBufferFromDocDef` + [ensurePdfMakeFonts](file:///c:/PROJECT/android/flutter_application_1/nuxt4/server/utils/pdfmake-fonts.ts) (`DejaVuSans` for crisp `₹` and UTF-8 text).
- Converts ProseMirror JSON nodes (`heading`, `paragraph`, `bulletList`, `orderedList`, `table` with `colSpan`/`rowSpan` + `headerRows: 1` + `dontBreakRows: true`, `image`, `pageBreak`) into `pdfmake` layout blocks.
- Renders consistent Firm Letterhead header, Customer/Quote metadata block, running page footer (`Quotation # • Rev X • Page X of Y`), optional Commercial Summary table, and Authorized Signatory footer.

### 6.2 Word Export (`server/utils/quotations/quotation-docx.ts`)
- Uses `docx` (`Document`, `Paragraph`, `TextRun`, `Table`, `TableRow`, `TableCell`, `WidthType`, `Header`, `Footer`) to generate a clean, editable `.docx` directly from the same ProseMirror JSON AST.
- Supports merged cells (`columnSpan`, `rowSpan`), nested lists, headings, inline formatting (`bold`, `italic`, `underline`, colors), and embedded images.

### 6.3 Excel BOQ Import & Export (`server/utils/quotations/quotation-excel.ts`)
- **Import `.xlsx` → Dynamic Table:** Upload any Excel sheet (up to capped rows/size using safe workbook reading via existing `safe-excel-loader` patterns) → parses visible sheet rows/merges and inserts directly as a dynamic `table` node into the quotation body.
- **Export Dynamic Tables → `.xlsx`:** Exports all pricing tables inside the quotation to Excel worksheets using `exceljs`. Where `qtyCol` & `rateCol` are mapped, writes live Excel formulas (`=C5*D5`, `=SUM(E5:E18)`) rather than dead hardcoded strings.

### 6.4 Email Dispatch
- Reuses [EmailDocumentModal.vue](file:///c:/PROJECT/android/flutter_application_1/nuxt4/app/components/accounting/EmailDocumentModal.vue) pattern (`POST /api/quotations/:id/email`) attaching the generated PDF (and optionally `.docx` / `.xlsx`), resolving recipient email from `customer_snapshot.email` or linked `Party`.

---

## 7. Explicit Conversion Flows (Quotation → Execution)

When a quotation reaches `ACCEPTED` status, allow explicit one-click conversion:

1. **Convert to Sales Invoice / Proforma (`/accounting/sales/new?fromQuotation=...`):**
   - If the quotation contains tables with mapped `Qty` / `Rate` (or selectable table rows), pre-fills `state.cart` on the Sales/Proforma page.
   - If the quotation is a lump-sum / custom rate matrix, pre-fills a `SERVICE` / lump-sum line item referencing `Quotation # (Rev X)` so the user reviews & saves cleanly.
2. **Convert to Client Work Order (`/documents`):**
   - Pre-fills the Client Work Order modal with Customer, Subject, Final Agreement amount (if `summary_config.enabled`), and links the Quotation PDF/ID as reference.
3. Marks quotation status as `CONVERTED` and appends to `converted_refs` for full audit traceability.

---

## 8. API Endpoints Specification

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/quotations` | `GET` | List quotations for active firm (search, status, kind, date filters, pagination) |
| `/api/quotations` | `POST` | Create new quotation/estimate (`DRAFT`) with atomic FY sequence number |
| `/api/quotations/[id]` | `GET` | Fetch full quotation + revisions list |
| `/api/quotations/[id]` | `PATCH` | Update envelope, `body_doc`, `summary_config`, or status |
| `/api/quotations/[id]` | `DELETE` | Delete `DRAFT` quotation (block hard delete once `SENT`/`CONVERTED`; allow archiving/`REJECTED`) |
| `/api/quotations/[id]/revise` | `POST` | Snapshot current state into `QuotationRevision` and increment `revision_no` |
| `/api/quotations/[id]/pdf` | `GET` | Render & stream PDF (`pdfmake` + `DejaVuSans`) |
| `/api/quotations/[id]/docx` | `GET` | Render & stream editable `.docx` (`docx`) |
| `/api/quotations/[id]/xlsx` | `GET` | Export table sections to `.xlsx` (`exceljs`) |
| `/api/quotations/[id]/email` | `POST` | Send quotation PDF via SMTP using existing mail dispatch utils |
| `/api/quotations/[id]/convert` | `POST` | Record conversion link and mark `CONVERTED` |
| `/api/quotations/import-excel` | `POST` | Parse safe `.xlsx` upload into ProseMirror `table` JSON nodes |
| `/api/quotations/ai-format` | `POST` | Optional BYOK AI helper converting rough text/RFP into structured ProseMirror JSON/Markdown |
| `/api/quotation-templates` | `GET`, `POST` | List & create full templates or snippet blocks |
| `/api/quotation-templates/[id]` | `PATCH`, `DELETE` | Update or remove template/snippet |

---

## 9. Security, Performance & Validation Guardrails

1. **Strict Firm Multi-Tenancy:** Every query, update, sequence increment, revision, template, and export must enforce `firm_id` resolved from `requireAuthSession(event)` + active firm header/guard.
2. **ProseMirror JSON Schema Validation:** Validate `body_doc` depth, allowed node/mark types, safe link protocols (`http://`, `https://`, `mailto:` only), and image payload caps (reject oversized raw base64 blobs > 500 KB per image / 2 MB total document to keep MongoDB fast).
3. **Safe Excel Imports:** Route `.xlsx` parsing through [safeExcelLoader.ts](file:///c:/PROJECT/android/flutter_application_1/nuxt4/server/utils/statementParser/safeExcelLoader.ts) (`loadSafeExcelWorkbook`) so uploads enforce the same ZIP/XXE/prototype-pollution and size guards already implemented in the project.
4. **Zero Accounting Side-Effects:** Enforce that `Quotation` never touches `Ledger`, `OpeningBalance`, `StockReg` quantities, or `Bill`.

---

## 10. Phased Implementation Plan

### Phase 1: Core Sub-Module, Dynamic Editor & PDF/Revisions (MVP)
- [ ] Add dependencies: `@tiptap/vue-3`, `@tiptap/starter-kit`, `@tiptap/extension-table`, `@tiptap/extension-table-row`, `@tiptap/extension-table-header`, `@tiptap/extension-table-cell`, `@tiptap/extension-text-align`, `@tiptap/extension-underline`, `@tiptap/extension-color`, `@tiptap/extension-text-style`, `@tiptap/extension-image` (all MIT).
- [ ] Create Mongoose models: `Quotation.ts`, `QuotationRevision.ts`, `QuotationTemplate.ts`, `QuotationSequence.ts`.
- [ ] Build server CRUD + revision + atomic FY sequence endpoints (`/api/quotations/*`).
- [ ] Build `prosemirrorToPdfMake` converter + `/api/quotations/[id]/pdf` + `/api/quotations/[id]/email`.
- [ ] Build frontend pages (`app/pages/quotations/index.vue`, `new.vue`, `[id].vue`) and reusable `QuotationEditor.vue` with dynamic column/merge controls and optional Summary toggle.

### Phase 2: Word/Excel Interop & Smart Table Helpers
- [ ] Implement `prosemirrorToDocx` (`/api/quotations/[id]/docx`) using `docx`.
- [ ] Implement Excel BOQ import (`/api/quotations/import-excel`) and formula export (`/api/quotations/[id]/xlsx`) using `exceljs`.
- [ ] Add optional table column-mapping (`Qty`, `Rate`, `Amount`, `Total Row` sum) + `F2` Stock Catalog cell quick-insert.
- [ ] Add clean Excel/Word clipboard paste normalization inside `QuotationEditor.vue`.

### Phase 3: Templates, Snippets, AI Drafting & Conversion
- [ ] Build `/quotations/templates` + in-editor *"Insert Snippet"* & *"Save as Template"* drawer (pre-seeded/user-saved patterns like Panel BOQ & Rate Matrix).
- [ ] Add optional BYOK AI *"Structure Rough Text into Quote"* button using existing multi-provider AI infrastructure.
- [ ] Build explicit *"Convert to Proforma / Sales Invoice / Work Order"* bridge + External Attachment mode (`EXTERNAL_FILE`).
- [ ] Add unit tests in `tests/quotations/` covering AST sanitization, optional table math, PDF/DOCX/XLSX generation, and revision snapshots.
