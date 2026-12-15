import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HonorRollStudentEntry } from '../../utils/honorRollUtils';
import { formatDisplayNumber, formatNumeralString, NumeralStyle } from '../../utils/numberFormat';
import {
  HONOR_CROWN_GOLD_PNG,
  HONOR_MEDAL_BRONZE_PNG,
  HONOR_MEDAL_SILVER_PNG,
} from './honorRollAssets';

export interface HonorRollPrintDocumentProps {
  schoolName: string;
  schoolLogo?: string;
  academicYearName: string;
  className: string;
  directorName?: string;
  numeralStyle?: NumeralStyle;
  topThree: HonorRollStudentEntry[];
  remaining: HonorRollStudentEntry[];
}

export interface HonorRollPageSlice {
  pageNumber: number;
  includePodium: boolean;
  rows: HonorRollStudentEntry[];
  isLastPage: boolean;
}

const PAGE_SAFETY_PX = 8;

export function paginateHonorRollRows(params: {
  remainingCount: number;
  rowHeights: number[];
  page1AvailableWithFooter: number;
  page1AvailableNoFooter: number;
  contAvailableWithFooter: number;
  contAvailableNoFooter: number;
}): { startIdx: number; endIdx: number; isPage1: boolean }[] {
  const {
    remainingCount,
    rowHeights,
    page1AvailableWithFooter,
    page1AvailableNoFooter,
    contAvailableWithFooter,
    contAvailableNoFooter,
  } = params;

  if (remainingCount === 0) {
    return [{ startIdx: 0, endIdx: 0, isPage1: true }];
  }

  const getHeight = (idx: number) => Math.max(20, rowHeights[idx] || 32);
  let totalRowsHeight = 0;
  for (let i = 0; i < remainingCount; i++) {
    totalRowsHeight += getHeight(i);
  }

  // Fits on Page 1 together with podium & director footer
  if (totalRowsHeight <= page1AvailableWithFooter) {
    return [{ startIdx: 0, endIdx: remainingCount, isPage1: true }];
  }

  const slices: { startIdx: number; endIdx: number; isPage1: boolean }[] = [];
  let cursor = 0;

  // Fill Page 1 (without footer, since overflow pushes to at least Page 2)
  let page1Used = 0;
  let page1End = 0;
  while (page1End < remainingCount) {
    const h = getHeight(page1End);
    if (page1Used + h > page1AvailableNoFooter) break;
    page1Used += h;
    page1End += 1;
  }
  slices.push({ startIdx: 0, endIdx: page1End, isPage1: true });
  cursor = page1End;

  // Fill Continuation Pages
  while (cursor < remainingCount) {
    let remHeight = 0;
    for (let i = cursor; i < remainingCount; i++) {
      remHeight += getHeight(i);
    }

    if (remHeight <= contAvailableWithFooter) {
      slices.push({ startIdx: cursor, endIdx: remainingCount, isPage1: false });
      cursor = remainingCount;
      break;
    }

    let used = 0;
    let end = cursor;
    while (end < remainingCount) {
      const h = getHeight(end);
      if (used + h > contAvailableNoFooter) break;
      used += h;
      end += 1;
    }

    // Ensure progress even if a single row exceeds available space
    if (end === cursor) {
      end = cursor + 1;
    }

    // Avoid leaving an orphaned empty footer-only trailing page if the last slice consumed all rows without footer space
    if (end === remainingCount && used > contAvailableWithFooter && end - cursor > 1) {
      end -= 1;
    }

    slices.push({ startIdx: cursor, endIdx: end, isPage1: false });
    cursor = end;
  }

  return slices;
}

const FrameCornerOrnaments: React.FC = () => (
  <>
    {/* Top-Right */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[6px] right-[6px] h-[18px] w-[18px] border-t-2 border-r-2 border-[#C59B38]"
      style={{ zIndex: 3 }}
    >
      <span className="absolute top-[3px] right-[3px] h-[7px] w-[7px] border-t border-r border-[#0F2347]/65" />
    </div>
    {/* Top-Left */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[6px] left-[6px] h-[18px] w-[18px] border-t-2 border-l-2 border-[#C59B38]"
      style={{ zIndex: 3 }}
    >
      <span className="absolute top-[3px] left-[3px] h-[7px] w-[7px] border-t border-l border-[#0F2347]/65" />
    </div>
    {/* Bottom-Right */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[6px] right-[6px] h-[18px] w-[18px] border-b-2 border-r-2 border-[#C59B38]"
      style={{ zIndex: 3 }}
    >
      <span className="absolute bottom-[3px] right-[3px] h-[7px] w-[7px] border-b border-r border-[#0F2347]/65" />
    </div>
    {/* Bottom-Left */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[6px] left-[6px] h-[18px] w-[18px] border-b-2 border-l-2 border-[#C59B38]"
      style={{ zIndex: 3 }}
    >
      <span className="absolute bottom-[3px] left-[3px] h-[7px] w-[7px] border-b border-l border-[#0F2347]/65" />
    </div>
  </>
);

const HonorTable: React.FC<{
  rows: HonorRollStudentEntry[];
  numeralStyle?: NumeralStyle;
}> = ({ rows, numeralStyle }) => {
  if (rows.length === 0) return null;
  return (
    <table className="honor-roll-table w-full border-collapse text-[12px]" dir="rtl">
      <thead>
        <tr className="bg-[#0F2347] text-white border-b-2 border-[#C59B38]">
          <th className="w-[12%] py-2 px-2.5 text-center font-extrabold border border-[#1E3A6D]">
            التسلسل
          </th>
          <th className="w-[48%] py-2 px-3 text-right font-extrabold border border-[#1E3A6D]">
            اسم الطالب
          </th>
          <th className="w-[18%] py-2 px-2.5 text-center font-extrabold border border-[#1E3A6D]">
            الشعبة
          </th>
          <th className="w-[22%] py-2 px-2.5 text-center font-extrabold border border-[#1E3A6D]">
            المعدل النهائي
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((entry, idx) => (
          <tr
            key={entry.student.id}
            className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF7F0]'}
            style={{ backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#FAF7F0' }}
          >
            <td className="py-[7px] px-2.5 text-center font-black text-[#0F2347] tabular-nums border border-[#E5DEC9]">
              {formatDisplayNumber(entry.rank, numeralStyle)}
            </td>
            <td className="py-[7px] px-3 text-right font-bold text-[#0F2347] border border-[#E5DEC9]">
              {entry.student.name}
            </td>
            <td className="py-[7px] px-2.5 text-center font-semibold text-[#334155] border border-[#E5DEC9]">
              {entry.sectionName}
            </td>
            <td className="py-[7px] px-2.5 text-center font-black text-[#8B691F] tabular-nums border border-[#E5DEC9]" dir="ltr">
              {formatDisplayNumber(entry.average, numeralStyle)}%
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const HonorRollPrintDocument: React.FC<HonorRollPrintDocumentProps> = ({
  schoolName,
  schoolLogo,
  academicYearName,
  className,
  directorName,
  numeralStyle,
  topThree,
  remaining,
}) => {
  const measureRef = useRef<HTMLDivElement>(null);

  const fallbackSlices = useMemo(
    () =>
      paginateHonorRollRows({
        remainingCount: remaining.length,
        rowHeights: remaining.map(() => 34),
        page1AvailableWithFooter: 330,
        page1AvailableNoFooter: 390,
        contAvailableWithFooter: 730,
        contAvailableNoFooter: 790,
      }),
    [remaining]
  );

  const [measuredSlices, setMeasuredSlices] = useState<
    { startIdx: number; endIdx: number; isPage1: boolean }[] | null
  >(null);

  useLayoutEffect(() => {
    const root = measureRef.current;
    if (!root) {
      setMeasuredSlices(null);
      return;
    }

    const pageEl = root.querySelector<HTMLElement>('[data-measure-page]');
    const frameInnerEl = root.querySelector<HTMLElement>('[data-measure-frame-inner]');
    const header1El = root.querySelector<HTMLElement>('[data-measure-header-1]');
    const titleEl = root.querySelector<HTMLElement>('[data-measure-title-block]');
    const podiumEl = root.querySelector<HTMLElement>('[data-measure-podium]');
    const contHeaderEl = root.querySelector<HTMLElement>('[data-measure-header-cont]');
    const theadEl = root.querySelector<HTMLElement>('[data-measure-thead]');
    const footerEl = root.querySelector<HTMLElement>('[data-measure-footer]');
    const rowEls = Array.from(root.querySelectorAll<HTMLElement>('[data-measure-honor-row]'));

    if (!pageEl || !frameInnerEl || !header1El || !titleEl || !footerEl) {
      setMeasuredSlices(null);
      return;
    }

    const innerRect = frameInnerEl.getBoundingClientRect();
    const innerStyle = window.getComputedStyle(frameInnerEl);
    const innerHeight =
      innerRect.height -
      (parseFloat(innerStyle.paddingTop) || 0) -
      (parseFloat(innerStyle.paddingBottom) || 0);

    // In JSDOM/hidden non-layout engines height is 0 — preserve clean fallback slices
    if (!innerHeight || innerHeight < 100) {
      setMeasuredSlices(null);
      return;
    }

    const measureTotalHeight = (el: HTMLElement | null) => {
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const st = window.getComputedStyle(el);
      return rect.height + (parseFloat(st.marginTop) || 0) + (parseFloat(st.marginBottom) || 0);
    };

    const header1H = measureTotalHeight(header1El);
    const titleH = measureTotalHeight(titleEl);
    const podiumH = measureTotalHeight(podiumEl);
    const contHeaderH = measureTotalHeight(contHeaderEl);
    const theadH = theadEl ? theadEl.getBoundingClientRect().height + 6 : 36;
    const footerH = measureTotalHeight(footerEl);
    const rowHeights = rowEls.map((r) => Math.max(20, r.getBoundingClientRect().height || 34));

    const page1AvailableNoFooter = Math.max(
      60,
      innerHeight - header1H - titleH - podiumH - theadH - PAGE_SAFETY_PX
    );
    const page1AvailableWithFooter = Math.max(40, page1AvailableNoFooter - footerH);

    const contAvailableNoFooter = Math.max(
      120,
      innerHeight - contHeaderH - theadH - PAGE_SAFETY_PX
    );
    const contAvailableWithFooter = Math.max(80, contAvailableNoFooter - footerH);

    setMeasuredSlices(
      paginateHonorRollRows({
        remainingCount: remaining.length,
        rowHeights,
        page1AvailableWithFooter,
        page1AvailableNoFooter,
        contAvailableWithFooter,
        contAvailableNoFooter,
      })
    );
  }, [schoolName, schoolLogo, academicYearName, className, directorName, numeralStyle, topThree, remaining]);

  const activeSlices = measuredSlices || fallbackSlices;
  const pages: HonorRollPageSlice[] = activeSlices.map((slice, idx) => ({
    pageNumber: idx + 1,
    includePodium: slice.isPage1,
    rows: remaining.slice(slice.startIdx, slice.endIdx),
    isLastPage: idx === activeSlices.length - 1,
  }));

  const displaySchoolName = schoolName?.trim() || 'إعدادية داقوق للبنين';
  const formattedYear = academicYearName
    ? formatNumeralString(academicYearName, numeralStyle)
    : '';
  const displayClassName = className?.trim() || '—';
  const displayDirectorName = directorName?.trim() || '';

  const first = topThree[0];
  const second = topThree[1];
  const third = topThree[2];

  const getRankBadgeLabel = (entry: HonorRollStudentEntry, slotIndex: number): string => {
    if (entry.rank === 1) return slotIndex > 0 ? 'المركز الأول (مكرر)' : 'المركز الأول';
    if (entry.rank === 2) return slotIndex === 2 ? 'المركز الثاني (مكرر)' : 'المركز الثاني';
    if (entry.rank === 3) return 'المركز الثالث';
    return `المركز ${formatDisplayNumber(entry.rank, numeralStyle)}`;
  };

  const renderPodiumBlock = (isMeasurement = false) => {
    if (topThree.length === 0) return null;
    return (
      <section
        {...(isMeasurement ? { 'data-measure-podium': true } : {})}
        className="mb-3.5 shrink-0"
        dir="rtl"
      >
        {/* 1st Place — Top & Centered, Larger & Prominent */}
        {first && (
          <div className="flex justify-center mb-2.5">
            <div
              className="honor-podium-first w-[66%] rounded-md border-2 border-[#C59B38] px-5 py-3 text-center relative"
              style={{
                background: 'linear-gradient(180deg, #FFFDF7 0%, #FBF3DC 100%)',
              }}
            >
              <div className="flex items-center justify-center gap-2 mb-1">
                <img
                  src={HONOR_CROWN_GOLD_PNG}
                  alt="تاج المركز الأول"
                  className="h-9 w-9 object-contain shrink-0"
                />
                <span className="text-[12px] font-black text-[#8B691F] tracking-wide">
                  {getRankBadgeLabel(first, 0)}
                </span>
              </div>
              <h2 className="text-[18px] font-black text-[#0F2347] leading-snug">
                {first.student.name}
              </h2>
              <div className="mt-1.5 flex items-center justify-center gap-4 text-[12px]">
                <span className="font-bold text-[#334155]">
                  الشعبة: <strong className="text-[#0F2347]">{first.sectionName}</strong>
                </span>
                <span className="text-[#C59B38] font-bold">•</span>
                <span className="font-bold text-[#334155]">
                  المعدل النهائي:{' '}
                  <strong className="text-[15px] font-black text-[#8B691F] tabular-nums" dir="ltr">
                    {formatDisplayNumber(first.average, numeralStyle)}%
                  </strong>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 2nd & 3rd Places — Below Rank 1, Balanced Left & Right */}
        {(second || third) && (
          <div className="honor-podium-pair grid grid-cols-2 gap-3" dir="rtl">
            {second && (
              <div
                className="rounded-md border-[1.5px] border-[#94A3B8] px-4 py-2.5 text-center"
                style={{
                  background: 'linear-gradient(180deg, #FFFFFF 0%, #F4F7FA 100%)',
                }}
              >
                <div className="flex items-center justify-center gap-1.5 mb-1">
                  <img
                    src={HONOR_MEDAL_SILVER_PNG}
                    alt="وسام المركز الثاني"
                    className="h-7 w-7 object-contain shrink-0"
                  />
                  <span className="text-[11px] font-black text-[#475569]">
                    {getRankBadgeLabel(second, 1)}
                  </span>
                </div>
                <h3 className="text-[14px] font-black text-[#0F2347] leading-snug">
                  {second.student.name}
                </h3>
                <div className="mt-1 flex items-center justify-center gap-3 text-[11px]">
                  <span className="font-bold text-[#475569]">
                    الشعبة: <strong className="text-[#0F2347]">{second.sectionName}</strong>
                  </span>
                  <span className="text-[#94A3B8]">•</span>
                  <span className="font-bold text-[#475569]">
                    المعدل:{' '}
                    <strong className="text-[13px] font-black text-[#0F2347] tabular-nums" dir="ltr">
                      {formatDisplayNumber(second.average, numeralStyle)}%
                    </strong>
                  </span>
                </div>
              </div>
            )}

            {third && (
              <div
                className="rounded-md border-[1.5px] border-[#C08552] px-4 py-2.5 text-center"
                style={{
                  background: 'linear-gradient(180deg, #FFFFFF 0%, #FCF6F0 100%)',
                }}
              >
                <div className="flex items-center justify-center gap-1.5 mb-1">
                  <img
                    src={HONOR_MEDAL_BRONZE_PNG}
                    alt="وسام المركز الثالث"
                    className="h-7 w-7 object-contain shrink-0"
                  />
                  <span className="text-[11px] font-black text-[#7C4A24]">
                    {getRankBadgeLabel(third, 2)}
                  </span>
                </div>
                <h3 className="text-[14px] font-black text-[#0F2347] leading-snug">
                  {third.student.name}
                </h3>
                <div className="mt-1 flex items-center justify-center gap-3 text-[11px]">
                  <span className="font-bold text-[#475569]">
                    الشعبة: <strong className="text-[#0F2347]">{third.sectionName}</strong>
                  </span>
                  <span className="text-[#C08552]">•</span>
                  <span className="font-bold text-[#475569]">
                    المعدل:{' '}
                    <strong className="text-[13px] font-black text-[#7C4A24] tabular-nums" dir="ltr">
                      {formatDisplayNumber(third.average, numeralStyle)}%
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="honor-roll-print-root w-full" dir="rtl">
      {/* Offscreen Measurement Container — NEVER carries .honor-print-page and is stripped from print/PDF/PNG */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="no-print pointer-events-none fixed left-[-10000px] top-0 opacity-0"
        style={{ zIndex: -1 }}
      >
        <article
          data-measure-page
          className="box-border flex h-[297mm] w-[210mm] flex-col bg-white p-[9mm]"
          dir="rtl"
        >
          <div
            data-measure-frame-inner
            className="flex flex-1 min-h-0 flex-col border-[1.5px] border-[#C59B38] px-[11mm] py-[8mm]"
          >
            <header
              data-measure-header-1
              className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 border-b border-[#DFC278]"
              dir="rtl"
            >
              <div className="text-right">
                <p className="text-[20px] font-black leading-tight">{displayClassName}</p>
              </div>
              <div className="min-w-[20mm] min-h-[20mm] flex items-center justify-center">
                {schoolLogo ? <img src={schoolLogo} alt="" className="h-[20mm] w-[20mm] object-contain" /> : null}
              </div>
              <div className="text-left flex flex-col items-end">
                <p className="text-[19px] font-black leading-tight">{displaySchoolName}</p>
                {formattedYear ? <p className="mt-1 text-[11px] font-bold">العام الدراسي {formattedYear}</p> : null}
              </div>
            </header>

            <div data-measure-title-block className="mt-3 mb-3 text-center">
              <h1 className="text-[26px] font-black leading-snug">لوحة الشرف</h1>
              <p className="mt-0.5 text-[14px] font-extrabold">نخبة التميّز العلمي</p>
              <p className="mt-1 text-[11px] font-semibold">تكريماً للجد والاجتهاد والتفوق.</p>
              <div className="mx-auto mt-2 h-1.5" />
            </div>

            {renderPodiumBlock(true)}

            <footer data-measure-footer className="mt-auto pt-4 flex justify-end shrink-0" dir="rtl">
              <div className="text-center min-w-[44mm]">
                {displayDirectorName ? <p className="text-[13px] font-black leading-snug">{displayDirectorName}</p> : null}
                <p className="text-[11px] font-bold mt-0.5">مدير المدرسة</p>
              </div>
            </footer>
          </div>
        </article>

        {/* Compact continuation header & table row height probe */}
        <div className="w-[170mm]" dir="rtl">
          <header
            data-measure-header-cont
            className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-2.5 mb-3 border-b border-[#DFC278]"
            dir="rtl"
          >
            <div className="text-right">
              <p className="text-[16px] font-black leading-tight">{displayClassName}</p>
            </div>
            <div className="flex items-center justify-center gap-2 min-h-[13mm]">
              {schoolLogo ? <img src={schoolLogo} alt="" className="h-[13mm] w-[13mm] object-contain" /> : null}
              <span className="text-[14px] font-black text-[#0F2347]">لوحة الشرف</span>
            </div>
            <div className="text-left flex flex-col items-end">
              <p className="text-[15px] font-black leading-tight">{displaySchoolName}</p>
              {formattedYear ? <p className="mt-0.5 text-[10px] font-bold">العام الدراسي {formattedYear}</p> : null}
            </div>
          </header>

          <table className="w-full border-collapse text-[12px]" dir="rtl">
            <thead data-measure-thead>
              <tr>
                <th className="w-[12%] py-2 px-2.5">التسلسل</th>
                <th className="w-[48%] py-2 px-3">اسم الطالب</th>
                <th className="w-[18%] py-2 px-2.5">الشعبة</th>
                <th className="w-[22%] py-2 px-2.5">المعدل النهائي</th>
              </tr>
            </thead>
            <tbody>
              {remaining.map((entry) => (
                <tr key={`meas-${entry.student.id}`} data-measure-honor-row>
                  <td className="py-[7px] px-2.5 text-center font-black tabular-nums">
                    {formatDisplayNumber(entry.rank, numeralStyle)}
                  </td>
                  <td className="py-[7px] px-3 text-right font-bold">{entry.student.name}</td>
                  <td className="py-[7px] px-2.5 text-center font-semibold">{entry.sectionName}</td>
                  <td className="py-[7px] px-2.5 text-center font-black tabular-nums" dir="ltr">
                    {formatDisplayNumber(entry.average, numeralStyle)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Actual Single-Source-of-Truth A4 Pages */}
      <div className="flex w-full flex-col items-center gap-6 print:gap-0" dir="rtl">
        {pages.map((page) => (
          <article
            key={page.pageNumber}
            className="honor-print-page box-border relative flex h-[297mm] min-h-[297mm] max-h-[297mm] w-[210mm] min-w-[210mm] max-w-[210mm] flex-col bg-white p-[9mm] text-slate-950 shadow-[0_12px_32px_rgba(15,23,42,0.14)] print:mb-0 print:shadow-none"
            dir="rtl"
          >
            {/* Outer Gold Frame */}
            <div
              className="honor-frame-outer relative flex flex-1 min-h-0 flex-col border-[1.5px] border-[#C59B38] px-[11mm] py-[8mm]"
              style={{
                background: 'linear-gradient(180deg, #FFFDF9 0%, #FFFFFF 55%, #FAF7F0 100%)',
              }}
            >
              {/* Inner Hairline Gold Border */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-[4px] border border-[#DFC278]"
                style={{ zIndex: 1 }}
              />

              {/* Geometric Corner Ornaments */}
              <FrameCornerOrnaments />

              {/* Subtle Background Watermark of Real School Logo */}
              {schoolLogo ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  style={{ zIndex: 0 }}
                >
                  <img
                    src={schoolLogo}
                    alt=""
                    className="h-[96mm] w-[96mm] object-contain select-none"
                    style={{ opacity: 0.055 }}
                  />
                </div>
              ) : null}

              {/* Page Content Foreground */}
              <div className="relative flex flex-1 min-h-0 flex-col" style={{ zIndex: 2 }}>
                {page.includePodium ? (
                  <>
                    {/* Page 1 Ceremonial Header */}
                    <header
                      className="honor-page-header grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 border-b border-[#DFC278]"
                      dir="rtl"
                    >
                      {/* Right Side (الجهة اليمنى): Class Name Only */}
                      <div className="text-right min-w-0">
                        <p className="text-[20px] font-black leading-tight text-[#0F2347]">
                          {displayClassName}
                        </p>
                      </div>

                      {/* Center (منتصف الورقة): School Logo Only (no fallback icon, no ministry lines) */}
                      <div className="flex items-center justify-center shrink-0 min-w-[20mm] min-h-[20mm]">
                        {schoolLogo ? (
                          <img
                            src={schoolLogo}
                            alt={displaySchoolName}
                            className="h-[20mm] w-[20mm] object-contain"
                          />
                        ) : null}
                      </div>

                      {/* Left Side (الجهة اليسرى): School Name + Academic Year */}
                      <div className="text-left flex flex-col items-end min-w-0">
                        <p className="text-[19px] font-black leading-tight text-[#0F2347]">
                          {displaySchoolName}
                        </p>
                        {formattedYear ? (
                          <p className="mt-1 text-[11px] font-bold text-[#8B691F] tabular-nums">
                            العام الدراسي {formattedYear}
                          </p>
                        ) : null}
                      </div>
                    </header>

                    {/* Centered Honor Board Title Block */}
                    <div className="mt-3 mb-3 text-center shrink-0">
                      <h1 className="text-[26px] font-black leading-snug text-[#0F2347]">
                        لوحة الشرف
                      </h1>
                      <p className="mt-0.5 text-[14px] font-extrabold text-[#B08629]">
                        نخبة التميّز العلمي
                      </p>
                      <p className="mt-1 text-[11px] font-semibold text-[#475569]">
                        تكريماً للجد والاجتهاد والتفوق.
                      </p>
                      <div className="mx-auto mt-2 flex items-center justify-center gap-2">
                        <span className="h-[1px] w-16 bg-[#DFC278]" />
                        <span className="h-1.5 w-1.5 bg-[#C59B38]" />
                        <span className="h-[1px] w-16 bg-[#DFC278]" />
                      </div>
                    </div>

                    {/* Middle Section: Top 3 Podium (or Empty State if no qualified students) */}
                    {topThree.length === 0 ? (
                      <div className="my-auto py-12 text-center border border-dashed border-[#DFC278] rounded-md bg-[#FAF7F0]/70 px-6">
                        <p className="text-[15px] font-black text-[#0F2347]">
                          لا توجد نتائج نهائية مكتملة ومؤهلة للعرض في لوحة الشرف لهذا الصف حتى الآن
                        </p>
                        <p className="mt-1.5 text-[12px] font-semibold text-[#64748B]">
                          يُشترط للترشيح في لوحة الشرف اكتمال درجات المواد النهائية ونجاح الطالب في جميع المواد المعتمدة.
                        </p>
                      </div>
                    ) : (
                      <>
                        {renderPodiumBlock(false)}
                        <div className="min-h-0 flex-1">
                          <HonorTable rows={page.rows} numeralStyle={numeralStyle} />
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {/* Continuation Page Compact Header */}
                    <header
                      className="honor-page-header grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-2.5 mb-3 border-b border-[#DFC278]"
                      dir="rtl"
                    >
                      <div className="text-right min-w-0">
                        <p className="text-[16px] font-black leading-tight text-[#0F2347]">
                          {displayClassName}
                        </p>
                      </div>
                      <div className="flex items-center justify-center gap-2 shrink-0 min-h-[13mm]">
                        {schoolLogo ? (
                          <img
                            src={schoolLogo}
                            alt={displaySchoolName}
                            className="h-[13mm] w-[13mm] object-contain"
                          />
                        ) : null}
                        <span className="text-[14px] font-black text-[#0F2347]">لوحة الشرف</span>
                      </div>
                      <div className="text-left flex flex-col items-end min-w-0">
                        <p className="text-[15px] font-black leading-tight text-[#0F2347]">
                          {displaySchoolName}
                        </p>
                        {formattedYear ? (
                          <p className="mt-0.5 text-[10px] font-bold text-[#8B691F] tabular-nums">
                            العام الدراسي {formattedYear}
                          </p>
                        ) : null}
                      </div>
                    </header>

                    <div className="min-h-0 flex-1">
                      <HonorTable rows={page.rows} numeralStyle={numeralStyle} />
                    </div>
                  </>
                )}

                {/* Bottom Footer (Last Page Only, Left Side Only, No Stamp/Signature Line) */}
                {page.isLastPage && (
                  <footer className="mt-auto pt-4 flex justify-end shrink-0" dir="rtl">
                    <div className="text-center min-w-[44mm]">
                      {displayDirectorName ? (
                        <p className="text-[13px] font-black text-[#0F2347] leading-snug">
                          {displayDirectorName}
                        </p>
                      ) : null}
                      <p className="text-[11px] font-bold text-[#64748B] mt-0.5">
                        مدير المدرسة
                      </p>
                    </div>
                  </footer>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
