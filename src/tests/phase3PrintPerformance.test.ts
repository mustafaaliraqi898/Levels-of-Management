/**
 * Phase 3 – Print Performance, PDF Export Optimization & Memory Efficiency Test Suite
 *
 * Covers all 18 required verification scenarios using isolated synthetic data
 * and temporary directories (zero real school data touched).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const {
  extractDuplicateDataImagesToMap,
  sanitizeAndWrapPrintHtml,
} = require('./electron/print-sanitizer.cjs');

// Set up a realistic JSDOM environment before importing printService
const dom = new JSDOM('<!DOCTYPE html><html lang="ar" dir="rtl"><head></head><body></body></html>', {
  url: 'http://localhost:3000/',
});
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).DOMParser = dom.window.DOMParser;

import {
  buildIsolatedReportHtml,
  buildIsolatedReportPayload,
  buildIsolatedReportPayloadAsync,
  exportToPdf,
  executePrint,
  invalidatePrintResourceCaches,
  isPrintJobActive,
  PrintProgress,
} from '../services/printService';

const REALISTIC_LOGO_DATA_URI = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'.repeat(600)}`; // ~24 KB base64
const SUBJECTS = [
  'التربية الإسلامية',
  'اللغة العربية',
  'اللغة الإنكليزية',
  'الرياضيات',
  'الفيزياء',
  'الكيمياء',
  'الأحياء',
  'التاريخ',
  'الجغرافية',
];

function buildStudentCardBatchElement(count: number, includeLogo = true): HTMLElement {
  const root = document.createElement('div');
  root.className = 'admin-grade-card-print-root';

  const batch = document.createElement('div');
  batch.className = 'student-grade-card-batch';

  const parts: string[] = [];
  for (let i = 1; i <= count; i++) {
    const padded = String(i).padStart(4, '0');
    const logoHtml = includeLogo
      ? `<img src="${REALISTIC_LOGO_DATA_URI}" alt="شعار المدرسة" width="48" height="48" />`
      : '';
    const rowsHtml = SUBJECTS.map(
      (subj, sIdx) =>
        `<tr><td>${subj}</td><td>${70 + ((i + sIdx) % 30)}</td><td>${75 + ((i + sIdx) % 25)}</td></tr>`
    ).join('');
    parts.push(
      `<div class="student-grade-card-batch-page" data-student-idx="${i}">` +
        `<section class="student-grade-card-sheet" data-student-id="stu-${padded}" data-margin-top-mm="5" data-margin-right-mm="5" data-margin-bottom-mm="5" data-margin-left-mm="5">` +
        `<header>${logoHtml}<h1>بطاقة الطالب رقم ${padded}</h1><p>الطالب التجريبي ${padded}</p></header>` +
        `<table><thead><tr>` +
        `<th><span class="student-card-vertical-header-opposite">الفصل الأول</span></th>` +
        `<th><span class="student-card-vertical-header-normal">نصف السنة</span></th>` +
        `<th>المجموع</th>` +
        `</tr></thead><tbody>${rowsHtml}</tbody></table>` +
        `</section>` +
        `</div>`
    );
  }
  batch.innerHTML = parts.join('');
  root.appendChild(batch);
  return root;
}

function buildSimpleDocElement(rootClass: string, pageClass: string, pageCount: number): HTMLElement {
  const root = document.createElement('div');
  root.className = rootClass;
  const pages: string[] = [];
  for (let i = 1; i <= pageCount; i++) {
    pages.push(`<div class="${pageClass}"><h2>صفحة ${i}</h2><p>محتوى عربي تجريبي</p></div>`);
  }
  root.innerHTML = pages.join('');
  return root;
}

function verifyStudentSequenceAndCount(html: string, expectedCount: number): {
  ok: boolean;
  foundCount: number;
  missing: number;
  duplicates: number;
  inOrder: boolean;
} {
  const matches = Array.from(html.matchAll(/data-student-id="stu-(\d+)"/g)).map((m) => Number(m[1]));
  const seen = new Set<number>();
  let duplicates = 0;
  let inOrder = true;
  for (let i = 0; i < matches.length; i++) {
    const val = matches[i];
    if (seen.has(val)) duplicates++;
    seen.add(val);
    if (val !== i + 1) inOrder = false;
  }
  const missing = Math.max(0, expectedCount - seen.size);
  return {
    ok: matches.length === expectedCount && missing === 0 && duplicates === 0 && inOrder,
    foundCount: matches.length,
    missing,
    duplicates,
    inOrder,
  };
}

async function runPhase3Tests() {
  console.log('--------------------------------------------------');
  console.log('🚀 Running Phase 3 Print Performance & Safety Suite...');
  console.log('--------------------------------------------------');

  let passed = 0;
  let failed = 0;
  const assert = (cond: boolean, label: string, detail?: string) => {
    if (cond) {
      console.log(`  ✅ PASSED: ${label}`);
      passed++;
    } else {
      console.error(`  ❌ FAILED: ${label}${detail ? ` (${detail})` : ''}`);
      failed++;
    }
  };

  // Inject a stylesheet so stylesheet caching is exercised
  const styleEl = document.createElement('style');
  styleEl.textContent = `.student-grade-card-sheet { direction: rtl; font-family: 'Cairo', sans-serif; }`;
  document.head.appendChild(styleEl);

  // 1. Scale tiers: 1, 40, 100, 250, 500, 1,000 cards
  const tiers = [1, 40, 100, 250, 500, 1000];
  for (const count of tiers) {
    const el = buildStudentCardBatchElement(count, true);
    const payload = buildIsolatedReportPayload(el, true, 'A4', {
      includeEmbeddedFonts: false,
      deduplicateImages: true,
    });
    const seq = verifyStudentSequenceAndCount(payload.html, count);
    const pageMatches = (payload.html.match(/class="student-grade-card-batch-page"/g) || []).length;
    const htmlSizeBytes = Buffer.byteLength(payload.html, 'utf8');
    const fits15MB = htmlSizeBytes < 15 * 1024 * 1024;

    assert(
      seq.ok,
      `[${count} بطاقة] ترتيب الطلاب كامل بدون نقص أو تكرار`,
      `found=${seq.foundCount}, missing=${seq.missing}, dup=${seq.duplicates}, inOrder=${seq.inOrder}`
    );
    assert(
      pageMatches === count,
      `[${count} بطاقة] عدد صفحات الطباعة يطابق عدد الطلاب (${pageMatches}/${count})`
    );
    assert(
      fits15MB,
      `[${count} بطاقة] حجم HTML المرسل لـ Electron أقل من حد 15MB (${(htmlSizeBytes / 1024 / 1024).toFixed(2)} MB)`
    );
    if (count >= 2) {
      assert(
        payload.stats.deduplicatedAssetCount === 1 && payload.stats.savedBytes > 0,
        `[${count} بطاقة] إزالة تكرار الشعار وتحويله إلى أصل خارجي واحد`,
        `assets=${payload.stats.deduplicatedAssetCount}, saved=${payload.stats.savedBytes}`
      );
      assert(
        !payload.html.includes(REALISTIC_LOGO_DATA_URI),
        `[${count} بطاقة] خلو HTML النهائي من نسخ الشعار Base64 المكررة`
      );
    }
    assert(
      payload.stats.usedFastPath,
      `[${count} بطاقة] تفعيل المسار السريع دون cloneNode الكامل`
    );
  }

  // 2. Preview vs PDF HTML parity check (same student sequence, classes, RTL, vertical header rules)
  const parityEl = buildStudentCardBatchElement(12, true);
  const standaloneHtml = buildIsolatedReportHtml(parityEl, false, 'A4');
  const ipcPayload = buildIsolatedReportPayload(parityEl, false, 'A4', {
    includeEmbeddedFonts: false,
    deduplicateImages: true,
  });
  const seqStandalone = verifyStudentSequenceAndCount(standaloneHtml, 12);
  const seqIpc = verifyStudentSequenceAndCount(ipcPayload.html, 12);
  assert(
    seqStandalone.ok && seqIpc.ok && seqStandalone.foundCount === seqIpc.foundCount,
    'تطابق كامل بين معاينة HTML وحزمة تصدير PDF (نفس الطلاب والترتيب والعدد)'
  );
  assert(
    standaloneHtml.includes('dir="rtl"') && ipcPayload.html.includes('dir="rtl"'),
    'حفظ اتجاه RTL في كل من المعاينة وحزمة PDF'
  );
  assert(
    ipcPayload.html.includes('student-card-vertical-header-opposite') &&
      ipcPayload.html.includes('rotate(180deg) !important') &&
      ipcPayload.html.includes('student-card-vertical-header-normal') &&
      ipcPayload.html.includes('transform: none !important'),
    'حفظ إصلاح دوران عناوين الأعمدة العمودية (opposite 180deg / normal none)'
  );

  // 3. Embedded Arabic fonts behavior: standalone keeps fonts, Electron IPC skips redundant base64 font transfer
  assert(
    standaloneHtml.includes('Zahra Arabic') && ipcPayload.html.includes('Cairo'),
    'حفظ الخطوط العربية في المعاينة المستقلة وحزمة Electron'
  );

  // 4. Cache invalidation works cleanly without throwing
  invalidatePrintResourceCaches();
  const afterInvalidatePayload = buildIsolatedReportPayload(parityEl, false, 'A4', {
    includeEmbeddedFonts: false,
    deduplicateImages: true,
  });
  assert(
    afterInvalidatePayload.stats.batchPages === 12,
    'نجاح إعادة البناء بعد استدعاء invalidatePrintResourceCaches()'
  );

  // 5. Async chunked serialization reports progress and preserves exact order
  const progressEvents: PrintProgress[] = [];
  const asyncEl = buildStudentCardBatchElement(60, true);
  const asyncPayload = await buildIsolatedReportPayloadAsync(asyncEl, true, 'A4', {
    includeEmbeddedFonts: false,
    deduplicateImages: true,
    batchSize: 15,
    onProgress: (p) => progressEvents.push(p),
  });
  assert(
    progressEvents.length >= 4 && progressEvents[progressEvents.length - 1].percent >= 90,
    `إبلاغ عن التقدم على دفعات (${progressEvents.length} تحديثات)`
  );
  assert(
    verifyStudentSequenceAndCount(asyncPayload.html, 60).ok,
    'حفظ ترتيب جميع الطلاب عند التسلسل غير المتزامن على دفعات'
  );

  // 6. AbortSignal cancellation stops batch serialization cleanly
  const abortController = new AbortController();
  let canceledByAbort = false;
  try {
    await buildIsolatedReportPayloadAsync(buildStudentCardBatchElement(100, true), true, 'A4', {
      batchSize: 10,
      signal: abortController.signal,
      onProgress: (p) => {
        if (p.completed >= 20) {
          abortController.abort();
        }
      },
    });
  } catch (err: any) {
    canceledByAbort = err?.name === 'AbortError';
  }
  assert(canceledByAbort, 'نجاح إلغاء التسلسل الكبير عبر AbortSignal دون استكمال الدفعات');

  // 7. Electron exportToPdf cancel, concurrency lock, and fail-then-retry recovery
  const origElectronAPI = (window as any).electronAPI;
  let ipcCallCount = 0;
  let resolveSlowCall: ((val: any) => void) | null = null;
  let notifySavePdfStarted: (() => void) | null = null;
  let shouldFailNext = false;

  const waitForNextSavePdf = () =>
    new Promise<void>((resolve) => {
      notifySavePdfStarted = resolve;
    });

  const flushSlowCall = (val: any) => {
    const fn = resolveSlowCall;
    resolveSlowCall = null;
    fn?.(val);
  };

  (window as any).electronAPI = {
    print: {
      savePdf: () =>
        new Promise((resolve, reject) => {
          ipcCallCount++;
          const notify = notifySavePdfStarted;
          notifySavePdfStarted = null;
          notify?.();
          if (shouldFailNext) {
            shouldFailNext = false;
            reject(new Error('Simulated IPC failure'));
            return;
          }
          resolveSlowCall = resolve;
        }),
      printDocument: () => Promise.resolve({ success: true }),
      saveImages: () => Promise.resolve({ success: true, files: [] }),
    },
  };

  // Start first job (stays pending), verify second concurrent job is rejected safely
  const job1Started = waitForNextSavePdf();
  const job1Promise = exportToPdf({
    title: 'اختبار_قفل_التزامن',
    element: buildStudentCardBatchElement(10, false),
    pageSize: 'A4',
    landscape: true,
  });
  await new Promise((r) => setTimeout(r, 10));
  assert(isPrintJobActive(), 'تفعيل قفل التزامن أثناء تصدير PDF');

  const job2Res = await exportToPdf({
    title: 'اختبار_طلب_متزامن',
    element: buildStudentCardBatchElement(5, false),
  });
  assert(
    !job2Res.success && Boolean(job2Res.error?.includes('قيد التنفيذ')),
    'رفض عملية التصدير المتزامنة الثانية بأمان دون تعطيل الأولى'
  );

  await job1Started;
  flushSlowCall({ success: true, filePath: '/tmp/test.pdf' });
  const job1Res = await job1Promise;
  assert(job1Res.success && !isPrintJobActive(), 'تحرير قفل التزامن بعد نجاح عملية التصدير');

  // Fail-then-retry recovery
  shouldFailNext = true;
  const failedRes = await exportToPdf({
    title: 'اختبار_فشل',
    element: buildStudentCardBatchElement(4, false),
  });
  assert(
    !failedRes.success && !isPrintJobActive(),
    'تحرير قفل التزامن تلقائياً عند فشل التصدير'
  );

  const retryStarted = waitForNextSavePdf();
  const retryPromise = exportToPdf({
    title: 'اختبار_إعادة_المحاولة',
    element: buildStudentCardBatchElement(4, false),
  });
  await retryStarted;
  flushSlowCall({ success: true, filePath: '/tmp/retry.pdf' });
  const retryRes = await retryPromise;
  assert(retryRes.success && ipcCallCount === 3, 'نجاح إعادة المحاولة مباشرة بعد الفشل');

  // Aborted exportToPdf returns canceled: true and releases lock
  const exportAbort = new AbortController();
  exportAbort.abort();
  const abortedExportRes = await exportToPdf({
    title: 'اختبار_إلغاء',
    element: buildStudentCardBatchElement(5, true),
    signal: exportAbort.signal,
  });
  assert(
    abortedExportRes.canceled === true && !isPrintJobActive(),
    'إرجاع canceled=true وتحرير القفل عند إلغاء exportToPdf'
  );

  // Restore electronAPI
  (window as any).electronAPI = origElectronAPI;

  // 8. Sanitizer deduplication + temp directory creation & complete cleanup + XSS security
  const rawHtml =
    `<style>.card { color: #000; }</style>` +
    `<div class="card"><script>alert(1)</script><iframe src="https://evil.example"></iframe>` +
    `<img src="${REALISTIC_LOGO_DATA_URI}" onerror="alert(2)" />` +
    `<img src="${REALISTIC_LOGO_DATA_URI}" alt="logo2" />` +
    `</div>`;
  const dedup = extractDuplicateDataImagesToMap(rawHtml, { minOccurrences: 2, minLength: 1024 });
  assert(
    dedup.deduplicatedCount === 1 && Object.keys(dedup.assets).length === 1,
    'استخراج الشعار المكرر في print-sanitizer.cjs قبل تمريره لـ DOMPurify'
  );
  const sanitized = sanitizeAndWrapPrintHtml(dedup.html, { landscape: true });
  assert(
    sanitized.includes('<!DOCTYPE html>') &&
      sanitized.includes('dir="rtl"') &&
      sanitized.includes('class="print-landscape"') &&
      !sanitized.includes('<script') &&
      !sanitized.includes('<iframe') &&
      !sanitized.includes('onerror') &&
      sanitized.includes('sg_print_asset_0.png'),
    'نجاح DOMPurify (RETURN_DOM_FRAGMENT) في إزالة XSS مع حفظ الأصول المحلية وRTL'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg_print_test_'));
  try {
    const htmlPath = path.join(tmpDir, 'document.html');
    fs.writeFileSync(htmlPath, sanitized, 'utf8');
    for (const [assetName, dataUri] of Object.entries(dedup.assets as Record<string, string>)) {
      const b64 = dataUri.slice(dataUri.indexOf(',') + 1);
      fs.writeFileSync(path.join(tmpDir, assetName), Buffer.from(b64, 'base64'));
    }
    assert(
      fs.existsSync(htmlPath) && fs.existsSync(path.join(tmpDir, 'sg_print_asset_0.png')),
      'كتابة ملف HTML والأصول الفريدة داخل مجلد مؤقت معزول بنجاح'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  assert(!fs.existsSync(tmpDir), 'حذف المجلد المؤقت والأصول بالكامل بعد انتهاء المهمة');

  // 9. Paper sizes & orientations: A4 portrait/landscape, A5 portrait/landscape
  const singleCard = buildStudentCardBatchElement(1, false);
  const a4Portrait = buildIsolatedReportHtml(singleCard, false, 'A4');
  const a4Landscape = buildIsolatedReportHtml(singleCard, true, 'A4');
  const a5Portrait = buildIsolatedReportHtml(singleCard, false, 'A5');
  const a5Landscape = buildIsolatedReportHtml(singleCard, true, 'A5');
  assert(
    a4Portrait.includes('size: A4 portrait') &&
      a4Landscape.includes('size: A4 landscape') &&
      a5Portrait.includes('size: A5 portrait') &&
      a5Landscape.includes('size: A5 landscape'),
    'دعم جميع أحجام واتجاهات الورق (A4/A5 طولي وأفقي)'
  );

  // 10. Different document types: student index, honor roll, exam slips, seating map, teacher/single card
  const indexDoc = buildIsolatedReportHtml(buildSimpleDocElement('student-index-root', 'index-print-page', 3), true, 'A5');
  const honorDoc = buildIsolatedReportHtml(buildSimpleDocElement('honor-roll-print-root', 'honor-print-page', 2), true, 'A5');
  const slipsDoc = buildIsolatedReportHtml(buildSimpleDocElement('exam-slips-print-root', 'exam-slips-page', 2), false, 'A4');
  const seatingDoc = buildIsolatedReportHtml(buildSimpleDocElement('seating-map-print-root', 'seating-map-page', 2), true, 'A4');
  assert(
    indexDoc.includes('size: A4 portrait !important;') &&
      honorDoc.includes('size: A4 portrait !important;') &&
      slipsDoc.includes('exam-slips-page') &&
      seatingDoc.includes('seating-map-page'),
    'حفظ قواعد العزل والصفحات لفهرست الطلبة ولوحة الشرف والقصاصات الامتحانية وخارطة القاعات'
  );

  // 11. executePrint honors AbortSignal safely
  const printAbort = new AbortController();
  printAbort.abort();
  const printAbortRes = await executePrint({
    element: singleCard,
    signal: printAbort.signal,
  });
  assert(
    printAbortRes.canceled === true && !isPrintJobActive(),
    'إرجاع canceled=true وتحرير القفل عند إلغاء executePrint'
  );

  console.log('--------------------------------------------------');
  console.log(`Phase 3 Test Summary: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');
  if (failed > 0) process.exit(1);
}

runPhase3Tests().catch((err) => {
  console.error('Fatal error in Phase 3 test suite:', err);
  process.exit(1);
});
