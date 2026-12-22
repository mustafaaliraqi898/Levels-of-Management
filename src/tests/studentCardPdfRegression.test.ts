/**
 * Regression test suite for single & batch Student Grade Card PDF export
 * using the REAL compiled Tailwind CSS v4 bundle from dist/assets/*.css
 * passed through electron/print-sanitizer.cjs (DOMPurify).
 *
 * Run with:
 *   npm run build && npx tsx src/tests/studentCardPdfRegression.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const {
  extractDuplicateDataImagesToMap,
  sanitizeAndWrapPrintHtml,
} = require('../../electron/print-sanitizer.cjs');

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL: ${name}`);
    console.error(`        ${err?.stack || err?.message || err}`);
  }
}

function loadRealTailwindV4Css(): string {
  const assetsDir = path.resolve(process.cwd(), 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) {
    throw new Error(
      `dist/assets not found at ${assetsDir}. Run "npm run build" before this regression test so real Tailwind v4 CSS is tested.`
    );
  }
  const cssFiles = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.css'))
    .map((f) => path.join(assetsDir, f));

  if (cssFiles.length === 0) {
    throw new Error(`No compiled CSS files found in ${assetsDir}.`);
  }

  const combined = cssFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(combined.length > 50_000, `Expected real compiled Tailwind v4 CSS (>50KB), got ${combined.length} bytes`);
  assert.ok(/@property\s+--tw-/i.test(combined), 'Expected compiled CSS to contain Tailwind v4 @property rules');
  assert.ok(
    /@property\s+[^{]+\{[^}]*syntax\s*:\s*["'][^"']*<[^"']*["']/i.test(combined),
    'Expected compiled CSS to contain @property syntax descriptors with angle brackets (<...>)'
  );
  return combined;
}

function installStyleSheets(doc: Document, entries: Array<{ id?: string; cssText: string }>) {
  const sheets = entries.map((entry) => ({
    href: null,
    ownerNode: entry.id ? { id: entry.id } : null,
    cssRules: [{ cssText: entry.cssText }],
    rules: [{ cssText: entry.cssText }],
  }));
  Object.defineProperty(doc, 'styleSheets', {
    configurable: true,
    get: () => sheets,
  });
}

function createFakeLogoDataUri(seed: string): string {
  // Valid-format PNG base64 > 1024 chars so deduplication exercises the real asset path
  const payload = Buffer.alloc(1200, seed.charCodeAt(0) & 0xff).toString('base64');
  return `data:image/png;base64,${payload}`;
}

function createSingleStudentCardElement(doc: Document, options?: {
  studentId?: string;
  studentName?: string;
  paperSize?: string;
  orientation?: string;
  margins?: { top: number; right: number; bottom: number; left: number };
  logoSrc?: string;
}): HTMLElement {
  const margins = options?.margins ?? { top: 5, right: 4, bottom: 5, left: 4 };
  const wrapper = doc.createElement('div');
  wrapper.className = 'printable-paper-sheet bg-white text-slate-950 font-sans flex flex-col box-border';
  wrapper.setAttribute('data-sa-print-paper', 'true');
  wrapper.setAttribute('dir', 'rtl');
  wrapper.innerHTML = `
    <div class="bg-white text-slate-950 font-sans w-full flex-1 min-h-0 flex flex-col" dir="rtl">
      <div
        class="student-grade-card-sheet bg-white w-full flex-1 flex flex-col"
        dir="rtl"
        data-student-id="${options?.studentId || 'stu-001'}"
        data-paper-size="${options?.paperSize || 'A5'}"
        data-orientation="${options?.orientation || 'portrait'}"
        data-margin-top-mm="${margins.top}"
        data-margin-right-mm="${margins.right}"
        data-margin-bottom-mm="${margins.bottom}"
        data-margin-left-mm="${margins.left}"
        style="background-color:#FFFFFF;display:flex;flex-direction:column;flex:1 1 0%;width:100%;min-height:0;"
      >
        <div class="flex flex-col w-full bg-white p-2">
          <div class="flex items-center justify-between">
            ${options?.logoSrc ? `<img src="${options.logoSrc}" alt="شعار المدرسة" class="w-12 h-12" />` : ''}
            <h1 class="font-bold text-slate-900">بطاقة درجات الطالب</h1>
            ${options?.logoSrc ? `<img src="${options.logoSrc}" alt="شعار الوزارة" class="w-12 h-12" />` : ''}
          </div>
          <p class="text-slate-900">الاسم: ${options?.studentName || 'أحمد علي محمد'}</p>
          <table class="w-full border-collapse">
            <thead><tr><th>المادة</th><th>الدرجة</th></tr></thead>
            <tbody>
              <tr><td>اللغة العربية</td><td>94</td></tr>
              <tr><td>الرياضيات</td><td>89</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  return wrapper;
}

function createBatchStudentCardsElement(
  doc: Document,
  students: Array<{ id: string; name: string }>,
  logoSrc: string,
  margins = { top: 4, right: 4, bottom: 4, left: 4 }
): HTMLElement {
  const batch = doc.createElement('div');
  batch.className = 'student-grade-card-batch';
  batch.setAttribute('dir', 'rtl');
  batch.innerHTML = students
    .map(
      (stu) => `
      <div class="student-grade-card-batch-page" data-student-id="${stu.id}">
        <div
          class="student-grade-card-sheet bg-white w-full flex-1 flex flex-col"
          dir="rtl"
          data-student-id="${stu.id}"
          data-paper-size="A5"
          data-orientation="portrait"
          data-margin-top-mm="${margins.top}"
          data-margin-right-mm="${margins.right}"
          data-margin-bottom-mm="${margins.bottom}"
          data-margin-left-mm="${margins.left}"
        >
          <div class="flex items-center justify-between bg-white w-full">
            <img src="${logoSrc}" alt="شعار" />
            <span>${stu.name}</span>
          </div>
          <table class="w-full">
            <tbody><tr><td>اللغة العربية</td><td>91</td></tr></tbody>
          </table>
        </div>
      </div>`
    )
    .join('');
  return batch;
}

function runMainProcessSanitizer(rawHtml: string, landscape: boolean) {
  const dedup = extractDuplicateDataImagesToMap(rawHtml);
  const zahraStyle = `<style data-electron-bundled-fonts="zahra-arabic">@font-face{font-family:'Zahra Arabic';src:url("data:font/opentype;base64,AAAA") format("opentype");font-weight:400;}</style>`;
  const htmlWithFonts = dedup.html.includes('</head>')
    ? dedup.html.replace('</head>', `${zahraStyle}\n</head>`)
    : `${zahraStyle}\n${dedup.html}`;
  const sanitizedHtml = sanitizeAndWrapPrintHtml(htmlWithFonts, { landscape });
  return { dedup, sanitizedHtml };
}

function getInlineStyleContent(sanitizedHtml: string): string {
  const dom = new JSDOM(sanitizedHtml);
  return Array.from(dom.window.document.head.querySelectorAll('style'))
    .map((el) => el.textContent || '')
    .join('\n');
}

async function main() {
  console.log('\nRunning Student Card PDF Regression Tests (real Tailwind v4 CSS + DOMPurify)...\n');

  const realTailwindCss = loadRealTailwindV4Css();
  const propertyCount = (realTailwindCss.match(/@property\s+/gi) || []).length;
  const angledSyntaxCount = (
    realTailwindCss.match(/@property\s+[^{]+\{[^}]*syntax\s*:\s*["'][^"']*<[^"']*["']/gi) || []
  ).length;
  console.log(
    `Loaded real Tailwind CSS v4 bundle: ${realTailwindCss.length} bytes, ${propertyCount} @property blocks (${angledSyntaxCount} with <...> syntax).\n`
  );

  // Set up JSDOM environment before importing printService
  const dom = new JSDOM('<!DOCTYPE html><html lang="ar" dir="rtl"><head></head><body></body></html>', {
    url: 'http://localhost:3000/',
  });
  (globalThis as any).window = dom.window;
  (globalThis as any).document = dom.window.document;
  (globalThis as any).HTMLElement = dom.window.HTMLElement;
  (globalThis as any).Node = dom.window.Node;
  (globalThis as any).DOMParser = dom.window.DOMParser;

  const printService = await import('../services/printService');
  const {
    buildIsolatedReportPayloadAsync,
    executePrint,
    exportToPdf,
    invalidatePrintResourceCaches,
    isPrintJobActive,
  } = printService;

  const baseEntries = [
    { cssText: realTailwindCss },
    // Simulate stale @page rule left by an earlier landscape report
    { id: 'dynamic-print-page-orientation-style', cssText: '@page { size: A4 landscape !important; margin: 12mm !important; }' },
  ];
  installStyleSheets(dom.window.document, baseEntries);
  invalidatePrintResourceCaches();

  const logoDataUri = createFakeLogoDataUri('A');

  // ---------------------------------------------------------------------------
  // Test Suite 1: Single Student Grade Card (ReportsView)
  // ---------------------------------------------------------------------------
  console.log('1. Single Student Grade Card (ReportsView)');

  await test('preserves real Tailwind v4 <style>, .flex, .bg-white, .w-full after DOMPurify', async () => {
    invalidatePrintResourceCaches();
    const el = createSingleStudentCardElement(dom.window.document, {
      studentName: 'زينب حسن كريم',
      paperSize: 'A5',
      orientation: 'portrait',
      margins: { top: 5, right: 4, bottom: 5, left: 4 },
      logoSrc: logoDataUri,
    });

    const payload = await buildIsolatedReportPayloadAsync(el, false, 'A5', {
      includeEmbeddedFonts: false,
      deduplicateImages: true,
    });
    const { sanitizedHtml } = runMainProcessSanitizer(payload.html, false);
    const styles = getInlineStyleContent(sanitizedHtml);

    assert.ok(styles.length > 200_000, `Expected preserved Tailwind v4 CSS (>200KB), got ${styles.length} bytes`);
    assert.ok(/\.flex\s*\{[^}]*display\s*:\s*flex/i.test(styles), 'Expected .flex { display: flex } to survive DOMPurify');
    assert.ok(/\.bg-white\s*\{/i.test(styles), 'Expected .bg-white rule to survive DOMPurify');
    assert.ok(/\.w-full\s*\{[^}]*width\s*:\s*100%/i.test(styles), 'Expected .w-full { width: 100% } to survive DOMPurify');
    assert.ok(sanitizedHtml.includes('زينب حسن كريم'), 'Arabic student name must survive sanitization');
    assert.ok(sanitizedHtml.includes("font-family:'Zahra Arabic'") || sanitizedHtml.includes("Zahra Arabic"), 'Zahra Arabic font face must remain present');
    assert.ok(sanitizedHtml.includes('size: A5 portrait !important;'), 'Must emit A5 portrait @page rule');
    assert.ok(sanitizedHtml.includes('margin: 5mm 4mm 5mm 4mm !important;'), 'Must emit custom card mm margins in @page rule');
    assert.ok(!sanitizedHtml.includes('size: A4 landscape !important;'), 'Must exclude stale #dynamic-print-page-orientation-style');
  });

  await test('keeps Almarai font link & 16px body override decoupled from Reports single student card', async () => {
    invalidatePrintResourceCaches();
    const el = createSingleStudentCardElement(dom.window.document, {
      paperSize: 'A5',
      orientation: 'portrait',
    });
    const payload = await buildIsolatedReportPayloadAsync(el, false, 'A5', {
      includeEmbeddedFonts: false,
      deduplicateImages: true,
    });
    assert.ok(
      !payload.html.includes('family=Almarai'),
      'Reports student card should not inherit Almarai Google Font link from preserveModernTailwindAndAlmarai'
    );
    assert.ok(
      !payload.html.includes("font-family: 'Almarai'"),
      'Reports student card body font stack should remain Cairo-first'
    );
  });

  await test('passes zero Electron native margins to savePdf for Reports single card with custom margins', async () => {
    let capturedSavePdfOpts: any = null;
    (dom.window as any).electronAPI = {
      print: {
        savePdf: async (opts: any) => {
          capturedSavePdfOpts = opts;
          return { success: true, filePath: '/tmp/student_card.pdf' };
        },
        printDocument: async () => ({ success: true }),
      },
    };
    invalidatePrintResourceCaches();
    const el = createSingleStudentCardElement(dom.window.document, {
      paperSize: 'A5',
      orientation: 'portrait',
      margins: { top: 5, right: 4, bottom: 5, left: 4 },
    });

    const res = await exportToPdf({
      title: 'بطاقة_درجات_أحمد',
      landscape: false,
      pageSize: 'A5',
      element: el,
    });

    assert.equal(res.success, true);
    assert.ok(capturedSavePdfOpts, 'savePdf should have been invoked');
    assert.equal(capturedSavePdfOpts.pageSize, 'A5');
    assert.equal(capturedSavePdfOpts.landscape, false);
    assert.deepEqual(
      capturedSavePdfOpts.margins,
      { top: 0, bottom: 0, left: 0, right: 0 },
      'exportToPdf must send zero Electron native margins when .student-grade-card-sheet defines data-margin-top-mm'
    );

    const { sanitizedHtml } = runMainProcessSanitizer(capturedSavePdfOpts.html, false);
    const styles = getInlineStyleContent(sanitizedHtml);
    assert.ok(styles.length > 200_000, 'savePdf HTML must keep compiled Tailwind v4 CSS after DOMPurify');
  });

  // ---------------------------------------------------------------------------
  // Test Suite 2: Batch Student Grade Cards (ReportsView)
  // ---------------------------------------------------------------------------
  console.log('\n2. Batch Student Grade Cards (ReportsView)');

  await test('preserves Tailwind flex/bg-white/w-full, student uniqueness, and margins for small batch', async () => {
    const students = [
      { id: 's-1', name: 'علي حسين' },
      { id: 's-2', name: 'فاطمة عباس' },
      { id: 's-3', name: 'مريم كاظم' },
    ];
    let capturedSavePdfOpts: any = null;
    (dom.window as any).electronAPI = {
      print: {
        savePdf: async (opts: any) => {
          capturedSavePdfOpts = opts;
          return { success: true, filePath: '/tmp/batch_cards.pdf' };
        },
        printDocument: async () => ({ success: true }),
      },
    };
    invalidatePrintResourceCaches();
    const batchEl = createBatchStudentCardsElement(dom.window.document, students, logoDataUri);
    const res = await exportToPdf({
      title: 'بطاقات_الصف',
      landscape: false,
      pageSize: 'A5',
      element: batchEl,
    });

    assert.equal(res.success, true);
    assert.deepEqual(capturedSavePdfOpts.margins, { top: 0, bottom: 0, left: 0, right: 0 });
    assert.ok(Object.keys(capturedSavePdfOpts.assets).length >= 1, 'Duplicate logo must be deduplicated into assets map');

    const { sanitizedHtml } = runMainProcessSanitizer(capturedSavePdfOpts.html, false);
    const styles = getInlineStyleContent(sanitizedHtml);
    assert.ok(styles.length > 200_000, 'Batch cards must retain compiled Tailwind v4 CSS after DOMPurify');
    assert.ok(/\.flex\s*\{[^}]*display\s*:\s*flex/i.test(styles), '.flex must survive in batch cards');
    assert.ok(/\.flex-col\s*\{[^}]*flex-direction\s*:\s*column/i.test(styles), '.flex-col must survive in batch cards');
    assert.ok(/\.bg-white\s*\{/i.test(styles), '.bg-white must survive in batch cards');
    assert.ok(/\.w-full\s*\{[^}]*width\s*:\s*100%/i.test(styles), '.w-full must survive in batch cards');

    const outDom = new JSDOM(sanitizedHtml);
    const pages = Array.from(outDom.window.document.querySelectorAll('.student-grade-card-batch-page'));
    assert.equal(pages.length, students.length, 'Batch page count must equal student count with no missing/extra pages');
    for (const stu of students) {
      assert.ok(sanitizedHtml.includes(stu.name), `Missing student name: ${stu.name}`);
    }
    const idOccurrences = students.map(
      (stu) => (capturedSavePdfOpts.html.match(new RegExp(`data-student-id="${stu.id}"`, 'g')) || []).length
    );
    // Each student appears once on batch-page and once on student-grade-card-sheet (no duplicates across pages)
    assert.deepEqual(idOccurrences, [2, 2, 2], 'Each student must appear exactly once per card page without duplication');
  });

  await test('preserves Tailwind CSS & all students on chunked async batch path (> batchSize)', async () => {
    const students = Array.from({ length: 12 }, (_, idx) => ({
      id: `chunk-${idx + 1}`,
      name: `طالب رقم ${idx + 1}`,
    }));
    invalidatePrintResourceCaches();
    const batchEl = createBatchStudentCardsElement(dom.window.document, students, logoDataUri);
    const payload = await buildIsolatedReportPayloadAsync(batchEl, false, 'A5', {
      includeEmbeddedFonts: false,
      deduplicateImages: true,
      batchSize: 5,
    });
    assert.equal(payload.stats.batchPages, 12);
    const { sanitizedHtml } = runMainProcessSanitizer(payload.html, false);
    const styles = getInlineStyleContent(sanitizedHtml);
    assert.ok(styles.length > 200_000, 'Chunked batch must retain compiled Tailwind v4 CSS after DOMPurify');
    const outDom = new JSDOM(sanitizedHtml);
    assert.equal(outDom.window.document.querySelectorAll('.student-grade-card-batch-page').length, 12);
  });

  // ---------------------------------------------------------------------------
  // Test Suite 3: Other Report Types (No Regression)
  // ---------------------------------------------------------------------------
  console.log('\n3. Other Reports & Print Parity');

  const fixedReports = [
    { name: 'Admin Grade Card', cls: 'admin-grade-card-print-root', expectAlmarai: true, pageSize: 'A4' as const },
    { name: 'Student Index', cls: 'index-print-page', expectAlmarai: true, pageSize: 'A4' as const },
    { name: 'Honor Roll', cls: 'honor-print-page', expectAlmarai: true, pageSize: 'A4' as const },
    { name: 'Exam Slips', cls: 'exam-slips-print-root', expectAlmarai: true, pageSize: 'A4' as const },
    { name: 'Seating Map', cls: 'seating-map-print-root', expectAlmarai: true, pageSize: 'A4' as const },
  ];

  for (const rpt of fixedReports) {
    await test(`${rpt.name} keeps Tailwind v4 CSS, Almarai config, and zero margins`, async () => {
      let captured: any = null;
      (dom.window as any).electronAPI = {
        print: {
          savePdf: async (opts: any) => {
            captured = opts;
            return { success: true, filePath: '/tmp/report.pdf' };
          },
          printDocument: async () => ({ success: true }),
        },
      };
      invalidatePrintResourceCaches();
      const el = dom.window.document.createElement('div');
      el.className = `${rpt.cls} bg-white w-full flex flex-col`;
      el.innerHTML = `<div class="p-2">${rpt.name}</div>`;

      const res = await exportToPdf({
        title: rpt.name,
        landscape: false,
        pageSize: rpt.pageSize,
        element: el,
      });
      assert.equal(res.success, true);
      assert.deepEqual(captured.margins, { top: 0, bottom: 0, left: 0, right: 0 });
      assert.equal(captured.html.includes('family=Almarai'), rpt.expectAlmarai);
      const { sanitizedHtml } = runMainProcessSanitizer(captured.html, false);
      const styles = getInlineStyleContent(sanitizedHtml);
      assert.ok(styles.length > 200_000, `${rpt.name} must preserve compiled Tailwind v4 CSS`);
    });
  }

  await test('General report without custom card margins does NOT receive forced zero margins', async () => {
    let capturedSavePdf: any = null;
    let capturedPrintDoc: any = null;
    (dom.window as any).electronAPI = {
      print: {
        savePdf: async (opts: any) => {
          capturedSavePdf = opts;
          return { success: true, filePath: '/tmp/general.pdf' };
        },
        printDocument: async (opts: any) => {
          capturedPrintDoc = opts;
          return { success: true };
        },
      },
    };
    invalidatePrintResourceCaches();
    const generalEl = dom.window.document.createElement('div');
    generalEl.className = 'bg-white text-slate-950 p-6 w-full';
    generalEl.innerHTML = '<h1>تقرير السجل العام</h1><table><tbody><tr><td>اختبار</td></tr></tbody></table>';

    const pdfRes = await exportToPdf({
      title: 'السجل_العام',
      landscape: true,
      pageSize: 'A4',
      element: generalEl,
    });
    assert.equal(pdfRes.success, true);
    assert.equal(capturedSavePdf.margins, undefined, 'General report must not have zero margins forced');

    const printRes = await executePrint({
      landscape: true,
      pageSize: 'A4',
      element: generalEl,
    });
    assert.equal(printRes.success, true);
    assert.equal(capturedPrintDoc.margins?.marginType, 'printableArea');
  });

  await test('executePrint passes marginType: none for single student card (matches exportToPdf)', async () => {
    let capturedPrintDoc: any = null;
    (dom.window as any).electronAPI = {
      print: {
        printDocument: async (opts: any) => {
          capturedPrintDoc = opts;
          return { success: true };
        },
        savePdf: async () => ({ success: true }),
      },
    };
    const el = createSingleStudentCardElement(dom.window.document, {
      paperSize: 'A5',
      orientation: 'portrait',
      margins: { top: 5, right: 4, bottom: 5, left: 4 },
    });
    const res = await executePrint({ landscape: false, pageSize: 'A5', element: el });
    assert.equal(res.success, true);
    assert.equal(capturedPrintDoc.margins?.marginType, 'none');
  });

  // ---------------------------------------------------------------------------
  // Test Suite 4: Error Handling & Print Lock Release
  // ---------------------------------------------------------------------------
  console.log('\n4. Error Handling, Cancellation & Lock Release');

  await test('releases activePrintJobInProgress when savePdf throws, allowing retry', async () => {
    let calls = 0;
    (dom.window as any).electronAPI = {
      print: {
        savePdf: async () => {
          calls += 1;
          if (calls === 1) throw new Error('Simulated Electron printToPDF failure');
          return { success: true, filePath: '/tmp/retry_ok.pdf' };
        },
        printDocument: async () => ({ success: true }),
      },
    };
    const el = createSingleStudentCardElement(dom.window.document);

    const first = await exportToPdf({ title: 'بطاقة_1', landscape: false, pageSize: 'A5', element: el });
    assert.equal(first.success, false);
    assert.equal(isPrintJobActive(), false, 'Lock must be released after thrown error');

    const second = await exportToPdf({ title: 'بطاقة_1', landscape: false, pageSize: 'A5', element: el });
    assert.equal(second.success, true, 'Retry export must succeed cleanly');
    assert.equal(isPrintJobActive(), false);
  });

  await test('releases activePrintJobInProgress when savePdf returns { success: false }', async () => {
    (dom.window as any).electronAPI = {
      print: {
        savePdf: async () => ({ success: false, error: 'تعذر توليد بيانات PDF من المستند المطبوع (ملف فارغ)' }),
        printDocument: async () => ({ success: true }),
      },
    };
    const el = createSingleStudentCardElement(dom.window.document);
    const res = await exportToPdf({ title: 'بطاقة_2', landscape: false, pageSize: 'A5', element: el });
    assert.equal(res.success, false);
    assert.equal(isPrintJobActive(), false);
  });

  await test('releases activePrintJobInProgress on AbortSignal cancellation', async () => {
    const controller = new AbortController();
    controller.abort();
    const el = createSingleStudentCardElement(dom.window.document);
    const res = await exportToPdf({
      title: 'بطاقة_ملغاة',
      landscape: false,
      pageSize: 'A5',
      element: el,
      signal: controller.signal,
    });
    assert.equal(res.success, false);
    assert.equal(res.canceled, true);
    assert.equal(isPrintJobActive(), false);
  });

  await test('blocks concurrent overlapping export and releases lock after first completes', async () => {
    let resolveFirst!: (v: any) => void;
    let markStarted!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    (dom.window as any).electronAPI = {
      print: {
        savePdf: () => {
          markStarted();
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        },
        printDocument: async () => ({ success: true }),
      },
    };
    const el = createSingleStudentCardElement(dom.window.document);

    const p1 = exportToPdf({ title: 'أول', landscape: false, pageSize: 'A5', element: el });
    await firstStarted;
    assert.equal(isPrintJobActive(), true);

    const p2 = await exportToPdf({ title: 'ثاني', landscape: false, pageSize: 'A5', element: el });
    assert.equal(p2.success, false);
    assert.ok(p2.error?.includes('قيد التنفيذ'), `Expected concurrency error message, got: ${p2.error}`);

    resolveFirst({ success: true, filePath: '/tmp/first.pdf' });
    const r1 = await p1;
    assert.equal(r1.success, true);
    assert.equal(isPrintJobActive(), false);

    // Subsequent call after completion should succeed
    (dom.window as any).electronAPI.print.savePdf = async () => ({ success: true, filePath: '/tmp/after.pdf' });
    const p3 = await exportToPdf({ title: 'ثالث', landscape: false, pageSize: 'A5', element: el });
    assert.equal(p3.success, true);
    assert.equal(isPrintJobActive(), false);
  });

  // ---------------------------------------------------------------------------
  // Test Suite 5: Batch Student Count Scale Tests (1, 25, 26, 30, 31, 50, 75, 119 students)
  // ---------------------------------------------------------------------------
  console.log('\n5. Batch Student Count Scale Tests (Streaming Deduplication & Large Batches)');

  const testCounts = [1, 25, 26, 30, 31, 50, 75, 119];
  for (const count of testCounts) {
    await test(`batch export scales successfully for ${count} students (streaming deduplication)`, async () => {
      const students = Array.from({ length: count }, (_, idx) => ({
        id: `stu-${idx + 1}`,
        name: `طالب اختبار رقم ${idx + 1}`,
      }));
      invalidatePrintResourceCaches();
      const batchEl = createBatchStudentCardsElement(dom.window.document, students, logoDataUri);

      const payload = await buildIsolatedReportPayloadAsync(batchEl, false, 'A5', {
        includeEmbeddedFonts: false,
        deduplicateImages: true,
        batchSize: 25,
      });

      assert.equal(
        payload.stats.batchPages,
        count,
        `Expected ${count} batch pages in payload stats, got ${payload.stats.batchPages}`
      );

      const { sanitizedHtml } = runMainProcessSanitizer(payload.html, false);
      const outDom = new JSDOM(sanitizedHtml);
      const pages = Array.from(outDom.window.document.querySelectorAll('.student-grade-card-batch-page'));
      assert.equal(pages.length, count, `Rendered DOM must contain exactly ${count} batch pages`);

      // Verify no base64 string leaked as visible text body
      const bodyText = outDom.window.document.body.textContent || '';
      assert.ok(
        !bodyText.includes('data:image/png;base64,iVBORw0KGgo'),
        'Base64 data URI must not leak as literal text in document body'
      );

      // Verify all student names are present
      for (const stu of students) {
        assert.ok(sanitizedHtml.includes(stu.name), `Missing student name in sanitized HTML: ${stu.name}`);
      }

      const styles = getInlineStyleContent(sanitizedHtml);
      assert.ok(styles.length > 200_000, 'Tailwind v4 CSS must be preserved at scale');
      assert.ok(/\.flex\s*\{[^}]*display\s*:\s*flex/i.test(styles), '.flex must be preserved');
    });
  }

  console.log(`\n========================================`);
  console.log(`Student Card PDF Regression Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
