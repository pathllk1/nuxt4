# Deep Technical Research: Market-Grade PDF to Excel & Word Conversion (Zero Paid APIs / Zero Extra Servers)

> **Goal:** Upgrade Enterprise PDF Studio's **PDF to Excel (`.xlsx`/`.csv`)** and **PDF to Word (`.docx`)** engines from basic coordinate text clustering to **iLovePDF / Solid Framework–caliber** business quality using **100% free, permissive open-source, browser-local technologies**—without paid APIs, additional servers, or `.env` additions.

---

## 1. Executive Summary & Architectural Reality Check

### Why Basic Client Extraction Falls Short
Commercial platforms like **iLovePDF**, **Smallpdf**, and desktop converters rely on multi-million-dollar proprietary SDKs (most notably **Solid Framework** by Solid Documents / Apryse, or server-hosted ML pipelines like **Adobe PDF Extract API** and **IBM Docling**).

PDF files do **not** contain semantic tables, paragraphs, headers, or columns. A PDF is a low-level drawing instruction stream (`drawGlyph(x, y)`, `moveTo`, `lineTo`, `rectangle`, `paintImageXObject`). Our current `parseLayoutPage` implementation reads only `getTextContent()` text strings and `(x, y)` coordinates, which causes five major market-grade failures:

| Defect in Basic Text Clustering | Real-World Symptom in `.xlsx` / `.docx` | Root Cause |
| :--- | :--- | :--- |
| **1. Blind to vector lines & boxes** | Bordered GST invoices/ledgers misalign columns when some cells are blank or wrapped | `getOperatorList()` path/stroke/fill rectangles are ignored |
| **2. Multi-line wrapped cell breakup** | A 3-line item description splits into 3 separate Excel rows (rows 2 & 3 lack Qty/Amount) | Row grouping only checks `Δy` between text spans instead of enclosing cell boxes |
| **3. Zero `.docx` images & typography** | Company logos, signatures, bold headers, italics, colors, and alignments vanish | Embedded images (`paintImageXObject`) and `textContent.styles` font metadata are unused |
| **4. Multi-column text scrambling** | Two-column contracts, balance sheets, or newsletters merge left + right columns into gibberish lines | No top-down **XY-Cut** column partitioning prior to line stitching |
| **5. Scanned PDFs return empty** | Camera/scanner PDFs export blank sheets or `"No extractable text found"` | Flat raster pages have zero PDF text tokens without OCR or visual AI |

---

## 2. Licensing & Legal Guardrails (Critical Check)

Before selecting WASM or open-source packages for a commercial/enterprise ERP application, license compatibility must be strictly verified:

| Technology / Package | License | Free for Closed-Source / Commercial ERP? | Notes & Risk |
| :--- | :--- | :--- | :--- |
| **`pdfjs-dist`** *(already installed)* | **Apache-2.0** | **Yes** | Permissive; runs natively in browser Web Workers |
| **`exceljs` / `docx` / `pdf-lib` / `jszip`** *(installed)* | **MIT** | **Yes** | Permissive; zero copyleft obligations |
| **`tesseract.js`** | **Apache-2.0** | **Yes** | Pure WASM browser OCR; safe for proprietary web apps |
| **`@huggingface/transformers`** | **Apache-2.0** | **Yes** | Runs quantized ONNX models in browser via WebGPU / WASM |
| **`microsoft/table-transformer-*`** (`Xenova` ONNX) | **MIT** | **Yes** | Pretrained DETR table & cell structure models (`~30 MB` q8) |
| `mupdf` / PyMuPDF / `@bentopdf/pymupdf-wasm` | **AGPL-3.0** | **No** *(without paid Artifex license)* | Network copyleft requires open-sourcing the entire app or purchasing an OEM license |
| LibreOffice / Docling (Python + PyTorch) | MPL-2.0 / MIT | N/A *(needs heavy Python/Linux container)* | Too large (`> 1–3 GB` with models/dependencies) for Vercel serverless functions or extra-server-free constraints |

**Conclusion:** Do **not** adopt `mupdf` / `@bentopdf/pymupdf-wasm` unless you budget for a commercial Artifex license. The **Apache-2.0 + MIT stack** below provides full capability at **$0 cost** with zero AGPL exposure.

---

## 3. Target 4-Layer Architecture (Browser-Local + Optional Existing BYOK AI)

Everything executes inside **dedicated browser Web Workers** so the Nuxt UI stays 60fps and sensitive GST/financial documents never leave the user's device:

```
                      [Uploaded PDF Document]
                                │
                                ▼
             ┌──────────────────────────────────────┐
             │ Page Analyzer (PDF.js Page Worker)   │
             │ • Vector Text + Font Styles          │
             │ • Operator List (Lines/Rects/Images) │
             └──────┬───────────────────────┬───────┘
                    │ Has Digital Text?     │ Scanned / Image-Only Page?
                    ▼                       ▼
     ┌─────────────────────────┐   ┌─────────────────────────────────┐
     │ LAYER 1: Vector & Style │   │ LAYER 3: Client WASM Vision/OCR │
     │ • Graphics State Matrix │   │ • tesseract.js (TSV Word BBox)  │
     │ • Lattice Border Grid   │   │ • Optional TATR-DETR ONNX Model │
     │ • Embedded Image Extract│   │   (WebGPU / WASM for tables)    │
     └──────────────┬──────────┘   └────────────────┬────────────────┘
                    └───────────────┬───────────────┘
                                    ▼
             ┌──────────────────────────────────────┐
             │ LAYER 2: Layout & Reading Tree Engine│
             │ • Header / Footer Cross-Page Dedup   │
             │ • Recursive XY-Cut++ Column Split    │
             │ • Lattice + Stream Table Fusion      │
             │ • ColSpan / RowSpan & Wrap Stitching │
             └──────────────┬───────────────────────┘
                            │
        ┌───────────────────┴───────────────────┐
        ▼                                       ▼
┌───────────────────┐                 ┌───────────────────────┐
│ ExcelJS Compiler  │                 │ OpenXML (.docx) Builder│
│ • Merged Cells    │                 │ • Logos via ImageRun  │
│ • Real Numbers    │                 │ • Multi-Column Sections│
│ • Header Styles   │                 │ • Native Styled Tables│
│ • Formula-Safe CSV│                 │ • Bold/Italic/Align   │
└───────────────────┘                 └───────────────────────┘
        ▲                                       ▲
        └──── (Optional LAYER 4: BYOK AI) ──────┘
       If user already configured an AI key (useAiKeys),
       opt-in "High-Precision AI Extract" uses Gemini/OpenAI
       Vision for chaotic/handwritten third-party scans.
```

---

## 4. Deep Dive: Each Layer & Exact Algorithms

### Layer 1: Vector Graphics, Border Lattice & Image/Font Extraction (Zero New Packages)

Uses `pdfjs-dist` APIs **already installed** in the app (`page.getOperatorList()`, `page.getTextContent()`, `page.objs`).

#### 1A. Affine Transformation Stack & Ruling Line Extractor (Camelot-Style *Lattice* Engine)
In PDF content streams, lines, table borders, and shaded header boxes exist in `operatorList.fnArray` and `operatorList.argsArray`, transformed by Current Transformation Matrices (`CTM`):

1. **Maintain a 2D Affine Matrix Stack** `[a, b, c, d, e, f]`:
   - `OPS.save`: push clone of `currentCTM`.
   - `OPS.restore`: pop previous `CTM`.
   - `OPS.transform`: multiply `currentCTM = multiplyMatrix(currentCTM, args)`.
   - `OPS.paintFormXObjectBegin` / `End`: track nested Form XObject transforms (important for invoices built from reusable templates like `pdfmake` / Crystal Reports / Tally!).
2. **Parse Path Geometry** (`OPS.constructPath`):
   - Note: In `pdfjs-dist` v4–v6, verify whether sub-ops inside `OPS.constructPath` hold `[opsArray, coordsArray, minMax]`.
   - Convert every `moveTo(x, y)` → `lineTo(x2, y2)` segment through `applyTransform(currentCTM, pt)`.
   - Convert every `rectangle(x, y, w, h)`:
     - When followed by `OPS.stroke` or `OPS.closeStroke` or `OPS.fillStroke`: emit **4 explicit ruling segments** (top, right, bottom, left).
     - When followed by `OPS.fill` (with non-white color) and thin (`h <= 3pt` or `w <= 3pt`): PDF generators like ReportLab and HTML-to-PDF Chrome print frequently draw **table borders as 0.5pt–1pt filled thin rectangles** rather than stroked lines! Detecting thin filled rectangles as ruling lines is essential.
     - When followed by `OPS.fill` and tall (`h > 8pt, w > 20pt`): record as a **Background Shading Box** (`fillColor` for Excel/Word cell shading, e.g., header row `#EEF2FF`!).
3. **Line Snapping & Merging (Tolerance `±2.5pt`)**:
   - Filter near-horizontal (`|y1 - y2| < 1.5`) and near-vertical (`|x1 - x2| < 1.5`) segments.
   - Sort and coalesce collinear overlapping/touching segments within `2.5pt` tolerance (many PDF writers draw each cell edge separately instead of one continuous border line).
4. **Grid Solver & Span Inference (`rowSpan` / `colSpan`)**:
   - Group horizontal Y-levels (`Y_0 < Y_1 < ... < Y_m`) and vertical X-levels (`X_0 < X_1 < ... < X_n`) within a connected component (one distinct table).
   - For each elementary grid cell `[r, c]` bounded by `(X_c, Y_r) → (X_{c+1}, Y_{r+1})`:
     - Check whether an internal right border exists between column `c` and `c+1` across row `r`. If missing across contiguous columns → assign `colSpan`!
     - Check whether an internal bottom border exists between row `r` and `r+1` across column `c`. If missing across contiguous rows → assign `rowSpan`!
   - **Map Text Tokens Into Exact Cell Boxes**:
     - Any text token whose center `(tx + tw/2, ty + th/2)` lies inside cell `[r, c]` belongs strictly to that cell.
     - Sort text inside each cell top-to-bottom then left-to-right and join wrapped lines with spaces or `\n` — **completely eliminating broken multi-line invoice rows!**

#### 1B. Extracting True Typography (`textContent.styles`) for `.docx`
Each item in `textContent.items` carries `item.fontName`, which indexes `textContent.styles[item.fontName]`:
- Inspect `fontFamily` / descriptor name (`ABCDEE+Inter-Bold`, `TimesNewRomanPS-ItalicMT`, `DejaVuSans-Bold`) to extract:
  - `isBold`: `/bold|black|heavy|semibold|demi|700|800|900/i`
  - `isItalic`: `/italic|oblique|slant/i`
  - `isMonospace`: `/mono|courier|consolas/i`
- Combine with `OPS.setFillRGBColor` / `OPS.setFillGray` / `OPS.setFillCMYKColor` state tracking to preserve accent text colors (e.g., red negative variances or green totals) in `.docx` `TextRun({ color })` and `ExcelJS` cell font colors!

#### 1C. Extracting Embedded Logos, Signatures & Figures for `.docx`
Using the same `operatorList` walk:
- When encountering `OPS.paintImageXObject` (`args[0] = imgId`) or `OPS.paintJpegXObject` or `OPS.paintInlineImageXObject`:
  - Retrieve image pixels from `page.objs.get(imgId)` or `page.commonObjs.get(imgId)` (note async `objs.get(id, callback)` safety when image loads lazily).
  - Read its bounding box directly from `currentCTM` (`x = CTM[4]`, `y = CTM[5]`, `width = hypot(CTM[0], CTM[1])`, `height = hypot(CTM[2], CTM[3])`).
  - Skip tiny `<= 2px` spacer masks or pure solid-color decorative bars; encode real images via offscreen Canvas (`PNG`/`JPEG`) and embed into Word with `docx`'s `ImageRun({ data, transformation: { width, height } })` positioned at the exact block/header slot!

---

### Layer 2: Document Flow, Reading Order & Borderless *Stream* Tables

Not every table has visible borders (e.g., bank statements or tax summaries often rely on pure whitespace alignment). Layer 2 handles layout segmentation cleanly:

#### 2A. Cross-Page Repeating Header & Footer Detection (Word Header/Footer XML)
- Compare top `12%` and bottom `10%` Y-bands across `>= 3` pages, normalizing page digits (`/\d+/g -> '#'`).
- Blocks repeating on `>= 60%` of pages (company name letterhead, `"Page # of #"`, confidential footers) are extracted **once** into native `.docx` `headers` / `footers` sections instead of repeating in the body or cluttering Excel sheets!

#### 2B. Recursive XY-Cut++ (Solving Multi-Column Reading Order)
1. **Mask Full-Width Cross-Column Blocks First** *(XY-Cut++ improvement)*:
   - Identify wide headings, banners, and wide detected Lattice tables whose width exceeds `> 65%` of printable content width and sit cleanly above/below narrower zones. Process them strictly in Y order as section dividers.
2. **Projection Profile Cuts on Remaining Sub-Regions**:
   - Build a 1D horizontal projection (X-coverage histogram) of block bounding boxes.
   - Any empty vertical gutter wider than `>= 1.5 × medianFontSize` spanning >= 75% of the region height splits the page vertically into Left Column / Right Column (or 3 columns).
   - Build a 1D vertical projection (Y-coverage histogram) to split blocks horizontally at paragraph gaps.
   - **Traverse the XY-Tree:** Horizontal cuts go Top-to-Bottom; Vertical cuts finish the entire **Left subtree** before starting the **Right subtree**.
3. **Word Multi-Column Emission Options**:
   - Either output cleanly in reading flow OR emit genuine multi-column Word sections (`section.properties.column: { count: 2, space: 720 }`) when symmetric 2-column prose spans > 50% of a page!

#### 2C. Improved Borderless (*Stream*) Table Engine
When no vector borders wrap a region, detect implicit tables rigorously instead of blindly treating any `>= 2` tokens as a table:
1. **Vertical Whitespace Projection Gutters**: Find persistent X-ranges with zero ink across `>= 3` consecutive horizontal lines. Every token within a row is assigned to the column span bounded by surrounding gutters, handling right-aligned number columns (`x + width`) separately from left-aligned description columns (`x`)!
2. **Consistency Scoring (Reject False Tables)**: A prose paragraph with two spaced spans (like indented first line or hyphenated dash) shouldn't turn into a 2-column table. Require either:
   - Aligned right edges across numeric/currency/date columns, **or**
   - Consistent `>= 3` rows sharing >= 70% column boundary overlap.
3. **Wrapped Sub-Row Merging in Stream Tables**:
   - If Row `k+1` only populates the text-heavy Description column (left columns blank AND numeric columns on the right are ALL blank) and vertical gap `< 1.3 × lineHeight`, merge Row `k+1`'s text back into Row `k`'s Description cell instead of emitting an orphan row! *(Fixes the single most common bank-statement & invoice extraction bug.)*
4. **Native Data Typing for Excel**:
   - Parse Indian/US formatted numbers (`₹ 1,25,400.50`, `(450.00)` -> `-450`), percentages (`18%` -> `0.18` with `0.00%` `numFmt`), and `dd-mm-yyyy` / `dd/mm/yyyy` dates into real Excel numeric/date types while preserving raw strings for invoice numbers (`SI/2026-27/0016`) and GSTINs so leading zeroes are never corrupted.

---

### Layer 3: In-Browser Scanned PDF & Deep-Learning Fallback (Zero Server Cost)

#### 3A. Automatic Scanned PDF OCR (`tesseract.js` — Apache-2.0)
- **Trigger:** For any page where native PDF text tokens `< 5` AND page contains a large painted image (`> 40%` of page area).
- **Pipeline (Inside Web Worker):**
  1. Render page at `200–250 DPI` onto OffscreenCanvas (apply optional light contrast/grayscale thresholding for crisp dark-on-light text).
  2. Call `tesseract.js` (`createWorker('eng')`, cached in IndexedDB by Tesseract.js after first load; optional multi-language pack like `'eng+hin'` on user toggle).
  3. Extract structured `words` bounding boxes `{ text, bbox: { x0, y0, x1, y1 }, confidence }` (or TSV output), transform pixel coordinates into PDF points `(x / scale, (canvasHeight - y) / scale)`, and feed directly into **Layer 2**!
  4. **Wait — bonus for scanned grid tables:** Perform fast pixel morphological horizontal/vertical line projection on the rendered canvas bitmap (scanning dark pixel runs > 20% width/height) to recover ruling lines from scanned bordered forms!

#### 3B. Optional Browser Neural Table Model (`@huggingface/transformers` + Microsoft Table-Transformer — Apache-2.0 / MIT)
For chaotic borderless tables, multi-tier nested headers, or scanned financial statements where rule-based heuristics struggle:
- **Models (`Xenova` ONNX q8 quantized ports, MIT License):**
  - `Xenova/table-transformer-detection` (locates exact table bounding boxes on rendered page canvas).
  - `Xenova/table-transformer-structure-recognition` (~`30 MB` q8 ONNX weights, cached permanently by browser Cache API after first opt-in download) predicts exact bounding boxes for: `table`, `table column`, `table row`, `table column header`, `table projected row header`, and `table spanning cell`.
- **Execution:** Runs via `onnxruntime-web` preferring **WebGPU** hardware acceleration (when Chrome/Edge supports it) with automatic **WASM SIMD** fallback inside a Web Worker.
- **Data Fusion:** Intersect the neural `table row × table column` cell boxes directly with PDF.js crisp vector text (zero OCR typos!) — or Tesseract OCR words if the PDF is a scan — giving **Docling/Adobe-level accuracy completely free in-browser**!

---

### Layer 4: Opt-In "AI Key Precision Mode" (Leveraging Existing App Feature)

Your application **already supports user-supplied API keys** via `useAiKeys.ts` (`IndexedDB` `ai_api_keys` store, supporting Gemini / OpenAI / Anthropic in browser/existing BFF routes without touching `.env` or paying for hosting).

When a user selects **"AI Precision Extract (Uses Your AI Key)"** on hard documents (e.g., crumpled thermal bills, multi-page third-party GST schedules, handwritten delivery slips):
1. Render target page(s) as `150–200 DPI` JPEG/PNG images.
2. Prompt the user's configured Vision model with a **strict structured JSON schema** returning:
   - Document hierarchy (`title`, `metadataPairs[]`, `paragraphs[]` with `align` & `bold`), and
   - Typed `tables[]` (`headers[]`, `rows[][]`, `colSpans`, numeric/currency cleanup).
3. Validate the JSON defensively (strip formulas against `CWE-1236`), then pass it through the exact same `ExcelJS` / `docx` builders and CSV-BOM sanitizer!

---

## 5. Phased Implementation Plan (Recommended Rollout)

| Phase | Scope | Extra Deps / Weight | Impact on Quality |
| :--- | :--- | :--- | :--- |
| **Phase 1: Vector Lattice + Styles + XY-Cut++** *(Highest ROI First)* | Move PDF parsing into a dedicated Web Worker; add `getOperatorList()` matrix stack, vector line/box lattice solver, `colSpan`/`rowSpan`, wrapped row merging, `textContent.styles` typography, image extraction (`ImageRun`), XY-Cut++ multi-column sorting, and Word Header/Footer extraction | **0 KB extra npm deps** (uses existing `pdfjs-dist`, `docx`, `exceljs`) | **Massive jump** — turns clean/bordered GST invoices, ledger statements, and reports into true Excel sheets & styled Word documents with logos |
| **Phase 2: Scanned PDF Pixel Grid + OCR Worker** | Add `tesseract.js` Web Worker on scanned/empty-text pages + pixel projection ruling-line detection for scanned forms | `tesseract.js` (Apache-2.0; lazy-loaded only when scan detected) | Unlocks **scanned bills, agreements, and photo PDFs** offline in browser |
| **Phase 3: AI Table-Transformer & BYOK Vision Toggle** | Add opt-in WebGPU/WASM `Xenova/table-transformer-structure-recognition` (`~30 MB` cached on demand) AND/OR opt-in `useAiKeys` Vision JSON extraction | `@huggingface/transformers` (lazy dynamic import on user opt-in only) | Handles irregular borderless statements & messy third-party documents at near-Adobe accuracy |

---

## 6. Strict Security & Stability Guardrails for Worker Upgrades

1. **Web Worker Isolation & Hard Caps:** Run all `getOperatorList()`, OCR, and ONNX loops inside a dedicated Web Worker (`AbortController` cancellation on unmount/reset; cap canvas scale with `computeSafeRenderScale` <= `4096px`; limit single batch/page count cleanly to prevent browser tab OOM).
2. **Memory Cleanup:** Explicitly zero `canvas.width = 0; canvas.height = 0;`, release `ImageBitmap.close()`, dispose ONNX tensors (`tensor.dispose()`), terminate unused OCR workers, and `.cleanup()` / `.destroy()` `PDFDocumentProxy`.
3. **Spreadsheet Formula Injection (`CWE-1236`) & Path Safety:** Every extracted text/OCR cell routed into CSV/Excel must pass `sanitizeCsvCell` and filename sanitization (`sanitizeFilename`), never trusting text/metadata strings extracted from third-party PDFs.
4. **Zero CSP Violations / External Scripts:** Bundle worker scripts via Vite `?url` / local modules; validate any HuggingFace cache/download origin strictly if Phase 3 ML downloads are enabled, and keep **Phase 1 + Existing Mode 100% offline-capable**.
5. **No AGPL Dependencies:** Exclude `mupdf` / `pymupdf` WASM packages to keep full commercial SaaS compliance at zero cost.
