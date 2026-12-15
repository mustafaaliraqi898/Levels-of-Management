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

    // Test 8: Administrative student index keeps its two-column layout in isolated PDF HTML.
    const fakeStudentIndexElement = {
      classList: { contains: (cls: string) => cls === 'index-print-page' || cls === 'student-grade-card-batch' },
      querySelector: (selector: string) => selector === '.index-print-page' ? {} : null,
      cloneNode: () => ({
        style: {},
        classList: { remove: () => {} },
        querySelectorAll: () => [],
        outerHTML: `
          <div class="student-grade-card-batch">
            <div class="index-print-page student-grade-card-batch-page">
              <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2"><table><tbody><tr><td>العمود الأيمن</td></tr></tbody></table></div>
                <div class="flex flex-col gap-2"><table><tbody><tr><td>العمود الأيسر</td></tr></tbody></table></div>
              </div>
            </div>
          </div>
        `,
      }),
      querySelectorAll: () => [],
    } as any;

    const studentIndexHtml = buildIsolatedReportHtml(fakeStudentIndexElement, false, 'A4');
    assert(
      studentIndexHtml.includes('.index-print-page > .grid') &&
        studentIndexHtml.includes('display: grid !important;') &&
        studentIndexHtml.includes('grid-template-columns: repeat(2, minmax(0, 1fr)) !important;'),
      'فرض تخطيط عمودين صريح داخل صفحة فهرست الطلبة في HTML المعزول لملف PDF'
    );
    assert(
      studentIndexHtml.includes('.index-print-page > .grid > div') &&
        studentIndexHtml.includes('flex-direction: column !important;') &&
        studentIndexHtml.includes('width: 100% !important;'),
      'الحفاظ على ترتيب ومقاسات محتوى كل عمود وجداوله داخل PDF فهرست الطلبة'
    );
    assert(
      studentIndexHtml.includes('size: A4 portrait !important;') &&
        studentIndexHtml.includes('height: 297mm !important;'),
      'الحفاظ على مقاس صفحات A4 العمودية في HTML المعزول لفهرست الطلبة'
    );
    assert(
      studentIndexHtml.includes('.index-print-page {') &&
        studentIndexHtml.includes('padding: 10mm 20mm !important;') &&
        studentIndexHtml.includes('page-break-after: always !important') &&
        !studentIndexHtml.includes('.student-grade-card-batch-page {'),
      'تطبيق قواعد صفحات الفهرست المستقلة فقط ومنع تداخل قواعد الطباعة الجماعية لبطاقات الطلبة'
    );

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
