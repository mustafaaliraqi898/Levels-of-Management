/**
 * Print & PDF Isolation Unit Test Suite
 */
import { buildIsolatedReportHtml, sanitizeCssForIsolatedPrint } from '../services/printService';

async function runPrintTests() {
  console.log('--------------------------------------------------');
  console.log('🖨️ Running Print & PDF Isolation Test Suite...');
  console.log('--------------------------------------------------');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✅ PASSED: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAILED: ${testName}`);
      failed++;
    }
  }

  // Mock a DOM environment for testing HTML serialization if document is not defined
  if (typeof document === 'undefined') {
    // In Node test runner, provide minimal mock
    const fakeElement = {
      cloneNode: () => ({
        style: {},
        classList: { remove: () => {} },
        querySelectorAll: () => [],
        outerHTML: '<div id="test-report"><p>كشف درجات تجريبي</p></div>',
      }),
      querySelectorAll: () => [],
      outerHTML: '<div id="test-report"><p>كشف درجات تجريبي</p></div>',
    } as any;

    (global as any).document = {
      querySelectorAll: () => [],
      styleSheets: [],
    };

    const html = buildIsolatedReportHtml(fakeElement, true);

    assert(html.includes('dir="rtl"'), 'اتجاه الصفحة المعزولة RTL');
    assert(html.includes('lang="ar"'), 'لغة المستند عربي lang="ar"');
    assert(html.includes('size: A4 landscape !important;'), 'تطبيق حجم واتجاه الورقة A4 landscape');
    assert(
      html.includes("'Cairo'") && html.includes("'Segoe UI'") && html.includes("'Traditional Arabic'"),
      'تضمين حزمة الخطوط العربية الأساسية وبدائل Windows المحلية عند انقطاع الإنترنت'
    );
    assert(
      html.includes('table-header-group !important') && html.includes('page-break-inside: avoid'),
      'تطبيق قواعد عدم تكسير صفوف الجداول وتكرار رأس الجدول عند الانتقال بين الصفحات'
    );
    assert(html.includes('print-isolated-sheet'), 'تغليف التقرير بحاوية عزل نظيفة بدون هوامش أو تشويش');
    assert(html.includes('.no-print, .no-print *') && html.includes('display: none !important;'), 'استثناء عناصر no-print من الطباعة والتصدير المعزول');
    assert(html.includes('<div id="test-report">'), 'احتواء المستند المعزول على محتوى التقرير المطلوب');

    // Test 2: Student Card Individual Grade Card full table isolation & portrait test
    const fakeStudentCardElement = {
      cloneNode: () => ({
        style: {},
        classList: { remove: () => {} },
        querySelectorAll: () => [],
        outerHTML: `
          <div class="printable-card">
            <h1>بطاقة الدرجات للعام الدراسي 2025-2026</h1>
            <p>اسم الطالب: أحمد علي محمد</p>
            <table class="w-full border-collapse border border-slate-800">
              <thead>
                <tr>
                  <th>الدروس</th>
                  <th>معدل الفصل الأول</th>
                  <th>درجة نصف السنة</th>
                  <th>معدل النصف الثاني</th>
                  <th>معدل السعي السنوي</th>
                  <th>الدرجة النهائية</th>
                  <th>الملاحظات</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>الرياضيات</td>
                  <td>85</td>
                  <td>90</td>
                  <td>88</td>
                  <td>88</td>
                  <td>92</td>
                  <td>ناجح</td>
                </tr>
              </tbody>
            </table>
            <div>الحالة النهائية للطالب: ناجح</div>
            <div>مدير المدرسة والختم الرسمي</div>
          </div>
        `,
      }),
      querySelectorAll: () => [],
      outerHTML: `
        <div class="printable-card">
          <h1>بطاقة الدرجات للعام الدراسي 2025-2026</h1>
          <p>اسم الطالب: أحمد علي محمد</p>
          <table class="w-full border-collapse border border-slate-800">
            <thead>
              <tr>
                <th>الدروس</th>
                <th>معدل الفصل الأول</th>
                <th>درجة نصف السنة</th>
                <th>معدل النصف الثاني</th>
                <th>معدل السعي السنوي</th>
                <th>الدرجة النهائية</th>
                <th>الملاحظات</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>الرياضيات</td>
                <td>85</td>
                <td>90</td>
                <td>88</td>
                <td>88</td>
                <td>92</td>
                <td>ناجح</td>
              </tr>
            </tbody>
          </table>
          <div>الحالة النهائية للطالب: ناجح</div>
          <div>مدير المدرسة والختم الرسمي</div>
        </div>
      `,
    } as any;

    const studentCardHtml = buildIsolatedReportHtml(fakeStudentCardElement, false); // portrait
    assert(studentCardHtml.includes('size: A4 portrait !important;'), 'تطبيق اتجاه الورقة العمودي A4 portrait لبطاقة الطالب الفردية');
    assert(studentCardHtml.includes('بطاقة الدرجات للعام الدراسي'), 'حفظ عنوان بطاقة درجات الطالب الفردية');
    assert(studentCardHtml.includes('الدروس') && studentCardHtml.includes('الدرجة النهائية'), 'وجود كامل أعمدة جدول درجات الطالب الفردية في الطباعة');
    assert(studentCardHtml.includes('الرياضيات') && studentCardHtml.includes('92'), 'تضمين أسماء المواد ودرجات الطالب داخل المستند المعزول للطباعة');
    assert(studentCardHtml.includes('الحالة النهائية للطالب: ناجح'), 'ظهور ملخص الحالة النهائية والتوقيع الرسمي مع جدول الدرجات');

    // Test 3: Single Student Card sheet with no hardcoded outer border, zero-margin edge-to-edge @page support & custom table width frame
    const zeroMarginAttrs: Record<string, string> = {
      'data-margin-top-mm': '0',
      'data-margin-right-mm': '0',
      'data-margin-bottom-mm': '0',
      'data-margin-left-mm': '0',
    };
    const fakeSingleSheetEdgeToEdge = {
      classList: { contains: (cls: string) => cls === 'student-grade-card-sheet' },
      getAttribute: (attr: string) => zeroMarginAttrs[attr] ?? null,
      cloneNode: () => ({
        style: {},
        classList: {
          contains: (cls: string) => cls === 'student-grade-card-sheet',
          remove: () => {},
        },
        querySelectorAll: () => [],
        outerHTML:
          '<div class="student-grade-card-sheet" data-margin-top-mm="0" data-margin-right-mm="0" data-margin-bottom-mm="0" data-margin-left-mm="0"><div class="student-card-table-frame" style="width:75%;margin-left:auto;margin-right:auto"><table></table></div></div>',
      }),
      querySelectorAll: () => [],
    } as any;

    const singleEdgeToEdgeHtml = buildIsolatedReportHtml(fakeSingleSheetEdgeToEdge, false, 'A5');
    assert(
      singleEdgeToEdgeHtml.includes('.student-grade-card-sheet') &&
        singleEdgeToEdgeHtml.includes('border: none !important;') &&
        !singleEdgeToEdgeHtml.includes('border: 2px solid #C5A15A'),
      'عدم فرض أي إطار خارجي ثابت في الطباعة وملف PDF عند غياب عنصر الإطار الحر'
    );
    assert(
      singleEdgeToEdgeHtml.includes('margin: 0mm 0mm 0mm 0mm !important;'),
      'دعم الهوامش الصفرية للطباعة حتى حواف الورقة عند ضبط هوامش البطاقة على 0 مم'
    );
    assert(
      singleEdgeToEdgeHtml.includes('student-card-table-frame') &&
        singleEdgeToEdgeHtml.includes('width:75%'),
      'المحافظة على عرض ومحاذاة إطار جدول الدرجات داخل البطاقة عند الطباعة'
    );

    // Test 4: Batch Multi-Page Student Cards with custom zero margins & no forced border
    const mockBatchSheetNode = {
      getAttribute: (attr: string) => zeroMarginAttrs[attr] ?? null,
    };
    const fakeBatchCardsElement = {
      classList: { contains: (cls: string) => cls === 'student-grade-card-batch' },
      cloneNode: () => ({
        style: {},
        classList: { contains: () => false, remove: () => {} },
        querySelectorAll: () => [],
        outerHTML:
          '<div class="student-grade-card-batch"><div class="student-grade-card-batch-page"><div class="student-grade-card-sheet" data-margin-top-mm="0" data-margin-right-mm="0" data-margin-bottom-mm="0" data-margin-left-mm="0"></div></div><div class="student-grade-card-batch-page"><div class="student-grade-card-sheet" data-margin-top-mm="0" data-margin-right-mm="0" data-margin-bottom-mm="0" data-margin-left-mm="0"></div></div></div>',
      }),
      querySelectorAll: (sel: string) =>
        sel === '.student-grade-card-sheet' ? [mockBatchSheetNode, mockBatchSheetNode] : [],
    } as any;

    const batchHtml = buildIsolatedReportHtml(fakeBatchCardsElement, false, 'A5');
    assert(
      batchHtml.includes('page-break-after: always !important') &&
        batchHtml.includes('overflow: visible !important'),
      'فصل بطاقات جميع الطلاب إلى صفحات مستقلة عند التصدير الجماعي'
    );
    assert(
      batchHtml.includes('border: none !important;') &&
        batchHtml.includes('margin: 0mm 0mm 0mm 0mm !important;'),
      'تطبيق التصميم الحر والهوامش المحددة بدون إطار مفروض على جميع بطاقات التصدير الجماعي'
    );

    // Test 5: Single Student Card wrapped inside PrintPreviewModal (.printable-paper-sheet)
    // must receive explicit mm heights (not 0px / calc(100% - 1px)) so absolute canvas nodes render in PDF
    const fakePreviewModalWrapper = {
      classList: {
        contains: (cls: string) => cls === 'printable-paper-sheet',
      },
      cloneNode: () => ({
        style: {},
        classList: { contains: () => false, remove: () => {} },
        querySelectorAll: () => [],
        outerHTML: `
          <div class="printable-paper-sheet">
            <div class="bg-white text-slate-950 font-sans w-full flex-1 min-h-0 flex flex-col" dir="rtl">
              <div class="student-grade-card-sheet" data-paper-size="A5" data-orientation="portrait" data-margin-top-mm="5" data-margin-right-mm="4" data-margin-bottom-mm="5" data-margin-left-mm="4">
                <img src="data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=" alt="شعار المدرسة" />
                <div>الطالب: زيد محمد حسن</div>
                <table><tbody><tr><td>الفيزياء</td><td>96</td></tr></tbody></table>
              </div>
            </div>
          </div>
        `,
      }),
      querySelectorAll: (sel: string) =>
        sel === '.student-grade-card-sheet'
          ? [
              {
                getAttribute: (attr: string) =>
                  ({
                    'data-margin-top-mm': '5',
                    'data-margin-right-mm': '4',
                    'data-margin-bottom-mm': '5',
                    'data-margin-left-mm': '4',
                  }[attr] ?? null),
              },
            ]
          : [],
    } as any;

    const singleA5Html = buildIsolatedReportHtml(fakePreviewModalWrapper, false, 'A5');
    // A5 portrait height = 210mm, minus top 5mm and bottom 5mm and 0.5mm safety = 199.5mm
    assert(
      singleA5Html.includes('height: 199.5mm !important;') &&
        singleA5Html.includes('min-height: 199.5mm !important;') &&
        singleA5Html.includes('.print-isolated-sheet > .printable-paper-sheet'),
      'اعتماد ارتفاع ملمتري صريح (199.5mm) للبطاقة الفردية A5 داخل PrintPreviewModal لمنع انهيار حاوية position:absolute إلى 0px'
    );
    assert(
      !singleA5Html.includes('height: calc(100% - 1px)'),
      'إزالة قاعدة calc(100% - 1px) المسببة لانهيار ارتفاع البطاقة الفردية في Chromium printToPDF'
    );
    assert(
      singleA5Html.includes('size: A5 portrait !important;') &&
        singleA5Html.includes('margin: 5mm 4mm 5mm 4mm !important;') &&
        singleA5Html.includes('زيد محمد حسن') &&
        singleA5Html.includes('data:image/webp;base64,'),
      'الحفاظ على حجم A5 والهوامش وبيانات الطالب وشعار WebP في HTML المعزول للبطاقة الفردية'
    );

    const singleA4LandscapeHtml = buildIsolatedReportHtml(fakePreviewModalWrapper, true, 'A4');
    // A4 landscape height = 210mm, minus 5mm - 5mm - 0.5mm = 199.5mm
    assert(
      singleA4LandscapeHtml.includes('size: A4 landscape !important;') &&
        singleA4LandscapeHtml.includes('height: 199.5mm !important;'),
      'اعتماد ارتفاع ملمتري صريح ومقاس A4 landscape للطباعة الفردية الأفقية'
    );

    // Test 6: Electron print-sanitizer.cjs wraps sanitized HTML in valid Standards-Mode HTML5 document
    // preserving @page, styles, Arabic text, WebP/PNG images, and body orientation class while blocking XSS
    const { createRequire } = await import('node:module');
    const req = createRequire(import.meta.url);
    const { sanitizeAndWrapPrintHtml } = req('../../electron/print-sanitizer.cjs');

    const sanitizedSingleCard = sanitizeAndWrapPrintHtml(singleA5Html, { landscape: false });
    assert(
      sanitizedSingleCard.startsWith('<!DOCTYPE html>') &&
        sanitizedSingleCard.includes('<html lang="ar" dir="rtl">') &&
        sanitizedSingleCard.includes('<meta charset="UTF-8">') &&
        sanitizedSingleCard.includes('<body class="print-portrait" dir="rtl">'),
      'الحفاظ على بنية HTML5 القياسية (DOCTYPE, html, head, meta UTF-8, body) بعد تمرير المستند عبر DOMPurify'
    );
    assert(
      sanitizedSingleCard.includes('size: A5 portrait !important;') &&
        sanitizedSingleCard.includes('height: 199.5mm !important;') &&
        sanitizedSingleCard.includes('زيد محمد حسن') &&
        sanitizedSingleCard.includes('الفيزياء') &&
        sanitizedSingleCard.includes('data:image/webp;base64,'),
      'بقاء قواعد @page وأبعاد البطاقة والنص العربي وشعار المدرسة سليمة داخل المستند المطهّر جاهزاً للطباعة وPDF'
    );

    const maliciousReport = singleA5Html.replace(
      '</body>',
      '<script>alert(1)</script><iframe src="https://evil.test"></iframe><img src="data:image/png;base64,AAAA" onload="alert(2)" /><a href="javascript:alert(3)">x</a></body>'
    );
    const sanitizedMalicious = sanitizeAndWrapPrintHtml(maliciousReport, { landscape: true });
    assert(
      !sanitizedMalicious.includes('<script>') &&
        !sanitizedMalicious.includes('<iframe') &&
        !sanitizedMalicious.includes('onload=') &&
        !sanitizedMalicious.includes('javascript:') &&
        sanitizedMalicious.includes('<body class="print-landscape" dir="rtl">') &&
        sanitizedMalicious.includes('زيد محمد حسن'),
      'حجب حمولات XSS الخطرة بالكامل مع الحفاظ على محتوى البطاقة الفردية في الوضع الأفقي'
    );

    // Test 7: Admin Grade Card (بطاقة درجات الإدارة) PDF/Preview parity
    const fs = await import('node:fs');
    const path = await import('node:path');

    const sampleTailwindCss = [
      '@property --tw-border-spacing-x { syntax: "<length>"; inherits: false; initial-value: 0; }',
      '@property --tw-ring-color { syntax: "<color>"; inherits: false; initial-value: #000; }',
      '@media print { @page { size: A4; margin: 8mm; } html, body { font-size: 10pt; } .printable-paper-sheet * { transform: none !important; } }',
      '.flex { display: flex; } .flex-col { flex-direction: column; } .flex-1 { flex: 1 1 0%; } .min-h-0 { min-height: 0px; }',
    ].join('\n');

    const cleanedCss = sanitizeCssForIsolatedPrint(sampleTailwindCss);
    assert(
      !cleanedCss.includes('"<length>"') &&
        !cleanedCss.includes('"<color>"') &&
        cleanedCss.includes('syntax:"*"') &&
        !cleanedCss.includes('margin: 8mm') &&
        cleanedCss.includes('.flex { display: flex; }'),
      'تنظيف واصفات @property وقواعد @page العامة في CSS مع الحفاظ على جميع أصناف Tailwind دون حذفها عبر DOMPurify'
    );

    // Simulate document.styleSheets containing both Tailwind/index.css and dynamic-print-page-orientation-style
    const prevDoc = (global as any).document;
    (global as any).document = {
      querySelectorAll: () => [],
      styleSheets: [
        {
          ownerNode: { id: 'app-main-css' },
          cssRules: [
            { cssText: '@property --tw-shadow { syntax: "<color>"; inherits: false; initial-value: transparent; }' },
            { cssText: '@media print { @page { size: A4; margin: 8mm; } html, body { font-size: 10pt; } }' },
            { cssText: '.flex { display: flex; }' },
            { cssText: '.flex-col { flex-direction: column; }' },
            { cssText: '.flex-1 { flex: 1 1 0%; }' },
            { cssText: '.min-h-0 { min-height: 0px; }' },
          ],
        },
        {
          ownerNode: { id: 'dynamic-print-page-orientation-style' },
          cssRules: [
            { cssText: '@media print { @page { size: a4 !important; margin: 8mm !important; } }' },
          ],
        },
      ],
    };

    const adminCardWrapper = {
      classList: { contains: (cls: string) => cls === 'printable-paper-sheet' },
      cloneNode: () => ({
        style: {},
        classList: { contains: () => false, remove: () => {} },
        querySelectorAll: () => [],
        outerHTML: `
          <div class="printable-paper-sheet">
            <div class="admin-grade-card-print-root bg-white w-full flex-1 min-h-0 flex flex-col" dir="rtl">
              <div class="student-grade-card-sheet" data-paper-size="A4" data-orientation="portrait" data-margin-top-mm="0" data-margin-right-mm="20" data-margin-bottom-mm="0" data-margin-left-mm="20">
                <table>
                  <thead>
                    <tr>
                      <th><span class="student-card-vertical-header-opposite" style="writing-mode: vertical-rl; transform: rotate(180deg);">معدل الفصل الأول</span></th>
                      <th><span class="student-card-vertical-header-normal" style="writing-mode: vertical-rl;">درجة الإكمال</span></th>
                    </tr>
                  </thead>
                  <tbody><tr><td>85</td><td></td></tr></tbody>
                </table>
              </div>
            </div>
          </div>
        `,
      }),
      querySelector: (sel: string) =>
        sel === '.admin-grade-card-print-root' ? {} : null,
      querySelectorAll: (sel: string) =>
        sel === '.student-grade-card-sheet'
          ? [
              {
                getAttribute: (attr: string) =>
                  ({
                    'data-margin-top-mm': '0',
                    'data-margin-right-mm': '20',
                    'data-margin-bottom-mm': '0',
                    'data-margin-left-mm': '20',
                  }[attr] ?? null),
              },
            ]
          : [],
    } as any;

    const rawAdminHtml = buildIsolatedReportHtml(adminCardWrapper, false, 'A4');
    (global as any).document = prevDoc;

    const sanitizedAdminHtml = sanitizeAndWrapPrintHtml(rawAdminHtml, { landscape: false });
    assert(
      sanitizedAdminHtml.includes('.flex { display: flex; }') &&
        sanitizedAdminHtml.includes('.min-h-0 { min-height: 0px; }') &&
        sanitizedAdminHtml.includes('admin-grade-card-print-root'),
      'بقاء أنماط Tailwind الكاملة سليمة داخل PDF بطاقة درجات الإدارة بعد التطهير عبر DOMPurify'
    );
    assert(
      sanitizedAdminHtml.includes('size: A4 portrait;') &&
        sanitizedAdminHtml.includes('margin: 0mm 20mm 0mm 20mm;') &&
        !sanitizedAdminHtml.includes('margin: 8mm'),
      'تطبيق مقاس الورقة وهوامش التصميم الفعلية (0/20/0/20 مم) لبطاقة درجات الإدارة دون تداخل margin: 8mm'
    );
    assert(
      sanitizedAdminHtml.includes('font-size: 16px !important;') &&
        sanitizedAdminHtml.includes('.student-card-vertical-header-opposite') &&
        sanitizedAdminHtml.includes('transform: rotate(180deg) !important;') &&
        !sanitizedAdminHtml.includes('.print-isolated-sheet * {\n      transform: none !important;'),
      'الحفاظ على حجم الجذر 16px وتدوير رؤوس الأعمدة العمودية (rotate(180deg)) في بطاقة درجات الإدارة عند الطباعة والتصدير'
    );
    assert(
      sanitizedAdminHtml.indexOf('.flex { display: flex; }') <
        sanitizedAdminHtml.indexOf('Zahra Arabic'),
      'ترتيب تضمين خط Zahra Arabic المدمج بعد أوراق الأنماط المضمنة لضمان عدم استبداله بمسارات نسبية'
    );

    const maliciousAdminHtml = rawAdminHtml.replace(
      '</body>',
      '<script>alert(9)</script><img src="x" onerror="alert(10)" /></body>'
    );
    const sanitizedMaliciousAdmin = sanitizeAndWrapPrintHtml(maliciousAdminHtml, { landscape: false });
    assert(
      !sanitizedMaliciousAdmin.includes('<script>') &&
        !sanitizedMaliciousAdmin.includes('onerror=') &&
        sanitizedMaliciousAdmin.includes('.flex { display: flex; }'),
      'استمرار حجب هجمات XSS داخل بطاقة درجات الإدارة بالتزامن مع الحفاظ على أنماط Tailwind'
    );

    // Test 8: Administrative student index full post-DOMPurify pipeline (HTML, Tailwind v4 CSS, .no-print stripping, XSS)
    const { JSDOM } = await import('jsdom');
    const os = await import('node:os');
    const { spawn } = await import('node:child_process');

    const distAssetsDir = path.join(process.cwd(), 'dist', 'assets');
    const distCssFile = fs.existsSync(distAssetsDir)
      ? fs.readdirSync(distAssetsDir).find((f) => f.endsWith('.css'))
      : undefined;
    const realOrMockTailwindCss = distCssFile
      ? fs.readFileSync(path.join(distAssetsDir, distCssFile), 'utf8')
      : [
          '@property --tw-border-spacing-x { syntax: "<length>"; inherits: false; initial-value: 0; }',
          '@media print { @page { size: A4; margin: 8mm; } html, body { font-size: 10pt; } }',
          '.grid { display: grid; } .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
          '.flex { display: flex; } .flex-col { flex-direction: column; } .gap-2 { gap: 0.5rem; } .gap-3 { gap: 0.75rem; }',
          '.bg-\\[\\#3156C9\\] { background-color: #3156C9; } .text-white { color: #ffffff; }',
        ].join('\n');

    const sampleLogoDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC';

    function buildStudentIndexPreviewDom(pageCount: number, totalStudents: number): {
      dom: InstanceType<typeof JSDOM>;
      paperEl: HTMLElement;
    } {
      const studentsPerPage = Math.ceil(totalStudents / pageCount);
      let nextSeq = 1;
      const pagesMarkup: string[] = [];

      for (let p = 0; p < pageCount; p++) {
        const remaining = Math.max(0, totalStudents - nextSeq + 1);
        const onThisPage = p === pageCount - 1 ? remaining : Math.min(remaining, studentsPerPage);
        const rightCount = Math.ceil(onThisPage / 2);
        const leftCount = Math.max(0, onThisPage - rightCount);

        const buildColumnRows = (count: number) => {
          let rows = '';
          for (let i = 0; i < count; i++) {
            const seq = nextSeq++;
            rows += `
              <tr>
                <td class="border border-slate-300 px-1 py-[3px] text-center tabular-nums">${seq}</td>
                <td class="border border-slate-300 px-1 py-[3px] text-right font-medium">الطالب التجريبي ${seq}</td>
                <td class="border border-slate-300 px-1 py-[3px] text-center tabular-nums">${6500 + seq}</td>
              </tr>`;
          }
          return rows;
        };

        const rightRows = buildColumnRows(rightCount);
        const leftRows = buildColumnRows(leftCount);

        pagesMarkup.push(`
          <article class="index-print-page box-border flex h-[297mm] min-h-[297mm] w-[210mm] flex-col bg-white px-[20mm] py-[10mm] text-slate-900 shadow-[0_10px_28px_rgba(15,23,42,0.14)] print:mb-0 print:break-after-page print:shadow-none" dir="rtl">
            <header class="mb-3 grid shrink-0 grid-cols-[1fr_2fr_1fr] items-center gap-2" dir="rtl">
              <div class="text-center leading-5">
                <p class="text-[11px] font-bold">إدارة</p>
                <p class="text-[12px] font-black">إعدادية داقوق للبنين</p>
              </div>
              <div class="text-center leading-5">
                <h1 class="text-[13px] font-black">فهرست بأسماء الطلبة للصفوف غير المنتهية</h1>
                <p class="text-[10px] text-slate-600">للعام الدراسي 2026-2027</p>
              </div>
              <div class="flex items-center justify-end">
                <img src="${sampleLogoDataUrl}" alt="شعار المدرسة" class="h-[18mm] w-[18mm] object-contain" />
              </div>
            </header>
            <div class="grid min-h-0 flex-1 grid-cols-2 gap-3">
              <div class="flex flex-col gap-2" dir="rtl">
                <section class="break-inside-avoid">
                  <div class="rounded-sm bg-[#3156C9] px-2 py-1.5 text-center text-white font-black text-[11px] leading-4">الرابع العلمي — شعبة أ</div>
                  <table class="w-full border-collapse text-[9px] leading-[1.25] text-slate-900">
                    <thead><tr class="bg-[#EEF2FA]"><th class="w-[12%] border border-slate-400 px-1 py-1 text-center">ت</th><th class="border border-slate-400 px-1 py-1 text-right">اسم الطالب</th><th class="w-[23%] border border-slate-400 px-1 py-1 text-center">رقم القيد</th></tr></thead>
                    <tbody>${rightRows}</tbody>
                  </table>
                </section>
              </div>
              <div class="flex flex-col gap-2" dir="rtl">
                ${
                  leftCount > 0
                    ? `<section class="break-inside-avoid">
                        <div class="rounded-sm bg-[#3156C9] px-2 py-1.5 text-center text-white font-black text-[11px] leading-4">الرابع العلمي — شعبة ب</div>
                        <table class="w-full border-collapse text-[9px] leading-[1.25] text-slate-900">
                          <thead><tr class="bg-[#EEF2FA]"><th class="w-[12%] border border-slate-400 px-1 py-1 text-center">ت</th><th class="border border-slate-400 px-1 py-1 text-right">اسم الطالب</th><th class="w-[23%] border border-slate-400 px-1 py-1 text-center">رقم القيد</th></tr></thead>
                          <tbody>${leftRows}</tbody>
                        </table>
                      </section>`
                    : ''
                }
              </div>
            </div>
            <footer class="mt-2 shrink-0 border-t border-slate-200 pt-1 text-center text-[9px] text-slate-500">صفحة ${p + 1} من ${pageCount}</footer>
          </article>
        `);
      }

      const dom = new JSDOM(`<!doctype html><html lang="ar" dir="rtl"><body>
        <div class="printable-paper-sheet" dir="rtl">
          <div aria-hidden="true" class="no-print pointer-events-none fixed left-[-10000px] top-0 opacity-0">
            <article data-measure-page class="box-border flex h-[297mm] w-[210mm] flex-col bg-white px-[20mm] py-[10mm]">
              <header data-measure-header>قياس</header>
              <footer data-measure-footer>صفحة 1 من 1</footer>
            </article>
          </div>
          <div class="flex w-full flex-col gap-5 print:gap-0" dir="rtl">
            ${pagesMarkup.join('\n')}
          </div>
        </div>
      </body></html>`);

      const paperEl = dom.window.document.querySelector('.printable-paper-sheet') as HTMLElement;
      return { dom, paperEl };
    }

    const indexPreviewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/AdminCard/AdminStudentIndexPrintPreview.tsx'),
      'utf8'
    );
    assert(
      !indexPreviewSrc.includes('data-measure-page\n          className="index-print-page'),
      'خلو عنصر القياس المخفي [data-measure-page] في AdminStudentIndexPrintPreview من صنف index-print-page'
    );

    const prevDocForIndex = (global as any).document;
    const prevWindowForIndex = (global as any).window;

    // Simulate realistic 3-page (244 students) preview through full buildIsolatedReportHtml -> sanitizeAndWrapPrintHtml
    const { dom: dom3, paperEl: paperEl3 } = buildStudentIndexPreviewDom(3, 244);
    (global as any).window = dom3.window;
    (global as any).document = {
      querySelectorAll: (sel: string) => dom3.window.document.querySelectorAll(sel),
      createElement: (tag: string) => dom3.window.document.createElement(tag),
      styleSheets: [
        {
          ownerNode: { id: 'app-main-css' },
          cssRules: [{ cssText: realOrMockTailwindCss }],
        },
        {
          ownerNode: { id: 'dynamic-print-page-orientation-style' },
          cssRules: [{ cssText: '@media print { @page { size: a4 portrait !important; margin: 8mm !important; } }' }],
        },
      ],
    };

    const rawIndex3Html = buildIsolatedReportHtml(paperEl3, false, 'A4');
    const sanitizedIndex3Html = sanitizeAndWrapPrintHtml(rawIndex3Html, { landscape: false });
    const sanitizedDom3 = new JSDOM(sanitizedIndex3Html);
    const sanitizedDoc3 = sanitizedDom3.window.document;
    const postPurifyPages3 = Array.from(sanitizedDoc3.querySelectorAll('.index-print-page'));

    assert(
      postPurifyPages3.length === 3 &&
        sanitizedDoc3.querySelectorAll('[data-measure-page]').length === 0 &&
        sanitizedDoc3.querySelectorAll('.no-print').length === 0,
      'بقاء 3 صفحات .index-print-page بالضبط بعد DOMPurify واستبعاد [data-measure-page] و.no-print تماماً'
    );
    assert(
      postPurifyPages3.every(
        (pageEl) =>
          Boolean(pageEl.querySelector('header')) &&
          Boolean(pageEl.querySelector('img')) &&
          pageEl.querySelectorAll('section').length >= 1 &&
          Boolean(pageEl.querySelector('footer'))
      ),
      'بقاء وسوم header وimg وsection وfooter سليمة داخل كل صفحة فهرست بعد DOMPurify'
    );
    assert(
      sanitizedIndex3Html.includes('.grid-cols-2') &&
        sanitizedIndex3Html.includes('grid-template-columns: repeat(2, minmax(0, 1fr)) !important;') &&
        sanitizedIndex3Html.includes('font-size: 16px !important;') &&
        sanitizedIndex3Html.includes('Almarai') &&
        sanitizedIndex3Html.includes('size: A4 portrait !important;') &&
        sanitizedIndex3Html.includes('margin: 0 !important;') &&
        !sanitizedIndex3Html.includes('margin: 8mm !important;'),
      'بقاء كامل قواعد Tailwind v4 وخط Almarai وحجم الجذر 16px ومقاس A4 عمودي بهوامش صفرية بعد DOMPurify'
    );

    const exportedSequences = Array.from(
      sanitizedDoc3.querySelectorAll('tbody tr td:first-child')
    ).map((td) => Number(td.textContent?.trim()));
    assert(
      exportedSequences.length === 244 &&
        exportedSequences[0] === 1 &&
        exportedSequences[243] === 244 &&
        exportedSequences.every((seq, idx) => seq === idx + 1),
      'الحفاظ على كامل الطلبة (244 طالباً) وترتيبهم وأرقام التسلسل المستمرة من 1 إلى 244 دون تغيير'
    );

    const maliciousIndexHtml = rawIndex3Html.replace(
      '</body>',
      '<script>alert(11)</script><img src="x" onerror="alert(12)" /></body>'
    );
    const sanitizedMaliciousIndex = sanitizeAndWrapPrintHtml(maliciousIndexHtml, { landscape: false });
    assert(
      !sanitizedMaliciousIndex.includes('<script>') &&
        !sanitizedMaliciousIndex.includes('onerror=') &&
        new JSDOM(sanitizedMaliciousIndex).window.document.querySelectorAll('.index-print-page').length === 3,
      'استمرار حجب XSS داخل فهرست الطلبة بالتزامن مع الحفاظ على صفحات المعاينة الثلاث'
    );

    // Verify Electron main.cjs saveImages excludes .no-print / [data-measure-page] and uses per-page scroll capture
    const electronMainSrc = fs.readFileSync(path.join(process.cwd(), 'electron/main.cjs'), 'utf8');
    assert(
      electronMainSrc.includes("!el.closest('.no-print') && !el.hasAttribute('data-measure-page')") &&
        electronMainSrc.includes('window.scrollTo(') &&
        electronMainSrc.includes('enableLargerThanScreen'),
      'تحصين مسار print:saveImages في electron/main.cjs لاستبعاد صفحات القياس المخفية والتقاط كل صفحة مستقلة'
    );

    // Test 9: Real Headless Chromium PDF & PNG integration check across 1, 2, 3 (244 students), and 5 pages
    const chromeExecutable = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
    if (fs.existsSync(chromeExecutable)) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'student-index-print-test-'));
      const chrome = spawn(
        chromeExecutable,
        [
          '--headless=new',
          '--no-sandbox',
          '--disable-gpu',
          '--remote-debugging-port=9244',
          `--user-data-dir=${path.join(tmpDir, 'profile')}`,
          'about:blank',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );

      try {
        let cdpReady = false;
        for (let i = 0; i < 40; i++) {
          try {
            const r = await fetch('http://127.0.0.1:9244/json/version');
            if (r.ok) {
              cdpReady = true;
              break;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 100));
        }
        assert(cdpReady, 'تشغيل Chromium لاختبار التكامل الفعلي لتصدير PDF وPNG');

        if (cdpReady) {
          const targets = (await (await fetch('http://127.0.0.1:9244/json/list')).json()) as Array<{
            webSocketDebuggerUrl: string;
          }>;
          const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
          await new Promise((res, rej) => {
            ws.onopen = res;
            ws.onerror = rej;
          });

          let idSeq = 1;
          const pending = new Map<number, { res: (v: any) => void; rej: (e: any) => void }>();
          ws.onmessage = (ev) => {
            const msg = JSON.parse(String(ev.data));
            if (msg.id && pending.has(msg.id)) {
              const entry = pending.get(msg.id)!;
              pending.delete(msg.id);
              if (msg.error) entry.rej(new Error(msg.error.message || 'CDP error'));
              else entry.res(msg.result);
            }
          };
          const sendCdp = (method: string, params: Record<string, any> = {}) =>
            new Promise<any>((res, rej) => {
              const id = idSeq++;
              pending.set(id, { res, rej });
              ws.send(JSON.stringify({ id, method, params }));
            });

          await sendCdp('Runtime.enable');
          await sendCdp('Page.enable');

          const scenarios = [
            { pages: 1, students: 32, label: 'صفحة واحدة (32 طالباً)' },
            { pages: 2, students: 110, label: 'صفحتان (110 طلاب)' },
            { pages: 3, students: 244, label: '3 صفحات (244 طالباً)' },
            { pages: 5, students: 380, label: '5 صفحات (380 طالباً)' },
          ];

          for (const scenario of scenarios) {
            const { dom, paperEl } = buildStudentIndexPreviewDom(scenario.pages, scenario.students);
            (global as any).window = dom.window;
            (global as any).document = {
              querySelectorAll: (sel: string) => dom.window.document.querySelectorAll(sel),
              createElement: (tag: string) => dom.window.document.createElement(tag),
              styleSheets: [
                {
                  ownerNode: { id: 'app-main-css' },
                  cssRules: [{ cssText: realOrMockTailwindCss }],
                },
              ],
            };

            const rawHtml = buildIsolatedReportHtml(paperEl, false, 'A4');
            const finalHtml = sanitizeAndWrapPrintHtml(rawHtml, { landscape: false });
            const docFile = path.join(tmpDir, `index_${scenario.pages}.html`);
            fs.writeFileSync(docFile, finalHtml, 'utf8');

            await sendCdp('Emulation.setDeviceMetricsOverride', {
              width: 900,
              height: 1250,
              deviceScaleFactor: 1,
              mobile: false,
            });
            await sendCdp('Page.navigate', { url: `file://${docFile}` });
            await new Promise((r) => setTimeout(r, 350));

            // Wait for fonts & images like Electron renderHtmlToPrintWindow
            const resourceState = await sendCdp('Runtime.evaluate', {
              expression: `(async () => {
                if (document.fonts && document.fonts.ready) {
                  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
                }
                const imgs = Array.from(document.images);
                const allImgsLoaded = imgs.every((img) => img.complete && img.naturalWidth > 0);
                const pages = Array.from(document.querySelectorAll('.index-print-page')).filter(
                  (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
                );
                const hasMeasure = document.querySelectorAll('[data-measure-page]').length > 0;
                return JSON.stringify({
                  allImgsLoaded,
                  imgCount: imgs.length,
                  domPageCount: pages.length,
                  hasMeasure,
                  fontsStatus: document.fonts ? document.fonts.status : 'unknown',
                });
              })()`,
              awaitPromise: true,
              returnByValue: true,
            });
            const parsedState = JSON.parse(resourceState.result.value);
            assert(
              parsedState.allImgsLoaded &&
                parsedState.imgCount === scenario.pages &&
                parsedState.domPageCount === scenario.pages &&
                !parsedState.hasMeasure,
              `اكتمال تحميل الصور والشعار والخطوط ومطابقة عدد صفحات DOM (${scenario.label})`
            );

            // 1) Verify PDF page count and A4 portrait dimensions
            const pdfResult = await sendCdp('Page.printToPDF', {
              landscape: false,
              printBackground: true,
              preferCSSPageSize: true,
              paperWidth: 8.27,
              paperHeight: 11.69,
              marginTop: 0,
              marginBottom: 0,
              marginLeft: 0,
              marginRight: 0,
            });
            const pdfBuf = Buffer.from(pdfResult.data, 'base64');
            const pdfLatin1 = pdfBuf.toString('latin1');
            const pdfPageMatches = pdfLatin1.match(/\/Type\s*\/Page\b/g) || [];
            const mediaBoxes = [...pdfLatin1.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
            const allA4Portrait =
              mediaBoxes.length > 0 &&
              mediaBoxes.every((m) => {
                const w = parseFloat(m[1]);
                const h = parseFloat(m[2]);
                return Math.abs(w - 595.28) < 2 && Math.abs(h - 841.89) < 2 && h > w;
              });
            assert(
              pdfPageMatches.length === scenario.pages && allA4Portrait,
              `إنتاج ملف PDF فعلي بعدد ${scenario.pages} صفحة وبمقاس A4 عمودي (${scenario.label})`
            );

            // 2) Verify PNG per-page capture count and exact A4 aspect dimensions
            await sendCdp('Runtime.evaluate', {
              expression: `(() => {
                const styleEl = document.createElement('style');
                styleEl.textContent = 'html, body { scrollbar-width: none !important; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }';
                document.head.appendChild(styleEl);
                document.body.style.paddingBottom = '1300px';
              })()`,
              returnByValue: true,
            });

            const pngShots: Buffer[] = [];
            let allPngRectsValid = true;
            for (let idx = 0; idx < scenario.pages; idx++) {
              const rectEval = await sendCdp('Runtime.evaluate', {
                expression: `(async () => {
                  const pages = Array.from(document.querySelectorAll('.index-print-page')).filter(
                    (el) => !el.closest('.no-print') && !el.hasAttribute('data-measure-page')
                  );
                  const target = pages[${idx}];
                  if (!target) return null;
                  const before = target.getBoundingClientRect();
                  window.scrollTo({ left: 0, top: Math.max(0, Math.floor(before.top + window.scrollY)), behavior: 'instant' });
                  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                  const after = target.getBoundingClientRect();
                  return JSON.stringify({
                    x: Math.max(0, Math.round(after.left)),
                    y: Math.max(0, Math.round(after.top)),
                    width: Math.round(after.width),
                    height: Math.round(after.height),
                    hasTwoCols: (() => {
                      const cols = target.querySelectorAll(':scope > div.grid > div');
                      if (cols.length !== 2) return false;
                      const headerCells = target.querySelectorAll(':scope > header > div');
                      const headerOk =
                        headerCells.length === 3 &&
                        Math.abs(headerCells[0].getBoundingClientRect().top - headerCells[2].getBoundingClientRect().top) < 20;
                      return (
                        headerOk &&
                        Math.abs(cols[0].getBoundingClientRect().top - cols[1].getBoundingClientRect().top) < 2 &&
                        cols[0].getBoundingClientRect().left !== cols[1].getBoundingClientRect().left
                      );
                    })(),
                  });
                })()`,
                awaitPromise: true,
                returnByValue: true,
              });
              const rect = rectEval.result?.value ? JSON.parse(rectEval.result.value) : null;
              if (
                !rect ||
                Math.abs(rect.width - 794) > 2 ||
                Math.abs(rect.height - 1123) > 2 ||
                !rect.hasTwoCols
              ) {
                allPngRectsValid = false;
              }
              const shot = await sendCdp('Page.captureScreenshot', {
                format: 'png',
                clip: {
                  x: rect.x,
                  y: rect.y + (await sendCdp('Runtime.evaluate', { expression: 'window.scrollY', returnByValue: true })).result.value,
                  width: rect.width,
                  height: rect.height,
                  scale: 1,
                },
              });
              pngShots.push(Buffer.from(shot.data, 'base64'));
            }

            assert(
              pngShots.length === scenario.pages &&
                pngShots.every((buf) => buf.length > 5000) &&
                allPngRectsValid,
              `التقاط ${scenario.pages} صور PNG مستقلة كاملة الأبعاد (794×1123px) بتخطيط عمودين (${scenario.label})`
            );
          }

          await sendCdp('Browser.close').catch(() => {});
          ws.close();
        }
      } finally {
        if (chrome.exitCode === null && chrome.signalCode === null) {
          chrome.kill('SIGTERM');
          await Promise.race([
            new Promise<void>((resolve) => chrome.once('close', () => resolve())),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
          if (chrome.exitCode === null && chrome.signalCode === null) {
            chrome.kill('SIGKILL');
            await Promise.race([
              new Promise<void>((resolve) => chrome.once('close', () => resolve())),
              new Promise<void>((resolve) => setTimeout(resolve, 1500)),
            ]);
          }
        }
        await new Promise((r) => setTimeout(r, 150));
        await fs.promises.rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }).catch(() => {});
      }
    }

    (global as any).document = prevDocForIndex;
    (global as any).window = prevWindowForIndex;

    // Verify source markers exist in AdminGradeCardView.tsx and StudentCardCanvas.tsx
    const adminViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/AdminCard/AdminGradeCardView.tsx'),
      'utf8'
    );
    const canvasSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/Reports/StudentCardCanvas.tsx'),
      'utf8'
    );
    assert(
      adminViewSrc.includes('admin-grade-card-print-root bg-white') &&
        adminViewSrc.includes('admin-grade-card-print-root student-grade-card-batch'),
      'ربط معاينتي البطاقة الفردية والجماعية في AdminGradeCardView بصنف admin-grade-card-print-root'
    );
    assert(
      canvasSrc.includes('student-card-vertical-header-opposite') &&
        canvasSrc.includes('student-card-vertical-header-normal'),
      'تمييز اتجاه رؤوس الأعمدة العمودية في StudentCardCanvas للحفاظ على اتجاه التدوير في PDF'
    );

    // Test 16: Regression verification of Individual Student Card (A5) and Batch Cards (A5) vertical column header direction in print & PDF
    const { JSDOM: JSDOMLocal } = await import('jsdom');
    const domInstance = new JSDOMLocal('<!DOCTYPE html><html><head></head><body></body></html>');
    const testDoc = domInstance.window.document;

    // 16.1 Individual Student Grade Card (A5)
    const indStudentCardEl = testDoc.createElement('div');
    indStudentCardEl.className = 'student-grade-card-sheet bg-white w-full flex-1 flex flex-col';
    indStudentCardEl.innerHTML = `
      <table>
        <thead>
          <tr>
            <th><span class="student-card-vertical-header-opposite" style="writing-mode: vertical-rl; transform: rotate(180deg);">معدل الفصل الأول</span></th>
            <th><span class="student-card-vertical-header-normal" style="writing-mode: vertical-rl;">درجة الإكمال</span></th>
          </tr>
        </thead>
      </table>
    `;
    const rawIndCardHtml = buildIsolatedReportHtml(indStudentCardEl, false, 'A5');
    const sanitizedIndCardHtml = sanitizeAndWrapPrintHtml(rawIndCardHtml, { landscape: false });

    assert(
      sanitizedIndCardHtml.includes('.student-card-vertical-header-opposite') &&
        sanitizedIndCardHtml.includes('transform: rotate(180deg) !important;'),
      'الحفاظ على تدوير الاتجاه المعاكس rotate(180deg) !important في بطاقة درجات الطالب الفردية (A5)'
    );
    assert(
      sanitizedIndCardHtml.includes('.student-card-vertical-header-normal') &&
        sanitizedIndCardHtml.includes('transform: none !important;'),
      'الحفاظ على الاتجاه الطبيعي transform: none !important في بطاقة درجات الطالب الفردية (A5)'
    );
    assert(
      !sanitizedIndCardHtml.includes('.print-isolated-sheet * {\n      transform: none !important;'),
      'عدم مسح تدوير رؤوس الأعمدة بقاعدة transform: none !important العامة في بطاقة الطالب الفردية'
    );
    assert(
      sanitizedIndCardHtml.includes('*:not(.student-card-vertical-header-opposite)'),
      'استثناء صنف .student-card-vertical-header-opposite بدقة من قاعدة تصفير التحويلات العامة'
    );

    // 16.2 Batch Student Grade Cards (A5)
    const batchCardsEl = testDoc.createElement('div');
    batchCardsEl.className = 'student-grade-card-batch';
    batchCardsEl.innerHTML = `
      <div class="student-grade-card-batch-page">
        <div class="student-grade-card-sheet">
          <table>
            <thead>
              <tr>
                <th><span class="student-card-vertical-header-opposite" style="writing-mode: vertical-rl; transform: rotate(180deg);">معدل الفصل الثاني</span></th>
              </tr>
            </thead>
          </table>
        </div>
      </div>
    `;
    const rawBatchHtml = buildIsolatedReportHtml(batchCardsEl, false, 'A5');
    const sanitizedBatchHtml = sanitizeAndWrapPrintHtml(rawBatchHtml, { landscape: false });

    assert(
      sanitizedBatchHtml.includes('.student-card-vertical-header-opposite') &&
        sanitizedBatchHtml.includes('transform: rotate(180deg) !important;'),
      'الحفاظ على تدوير الاتجاه المعاكس rotate(180deg) !important في دفعة بطاقات درجات الطلاب (A5)'
    );
    assert(
      !sanitizedBatchHtml.includes('.print-isolated-sheet * {\n      transform: none !important;'),
      'عدم مسح تدوير رؤوس الأعمدة بقاعدة transform: none !important العامة في دفعة بطاقات درجات الطلاب'
    );
  }

  console.log('--------------------------------------------------');
  console.log(`📊 Print Test Results: ${passed} Passed, ${failed} Failed`);
  console.log('--------------------------------------------------');

  if (failed > 0) {
    process.exit(1);
  }
}

runPrintTests().catch((err) => {
  console.error('Fatal print test error:', err);
  process.exit(1);
});
