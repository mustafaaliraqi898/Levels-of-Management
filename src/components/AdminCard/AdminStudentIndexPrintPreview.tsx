import React, { useLayoutEffect, useRef, useState } from 'react';
import { Student, SchoolClass, Section } from '../../types';
import { getAdminStudentSequence } from '../../utils/adminSequenceUtils';
import { PrintPreviewModal } from '../Common/PrintPreviewModal';

export interface IndexSectionGroup {
  schoolClass: SchoolClass;
  section: Section;
  students: Student[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  academicYearName: string;
  schoolName: string;
  schoolLogo?: string;
  groupTitle: string;
  groups: IndexSectionGroup[];
  studentSequences: Record<string, number>;
}

interface ColumnGroup {
  className: string;
  sectionName: string;
  students: Student[];
}

interface IndexPage {
  right: ColumnGroup[];
  left: ColumnGroup[];
}

const COLUMN_GAP_PX = 8;
const PAGE_SAFETY_PX = 3;

function paginateMeasuredGroups(
  groups: IndexSectionGroup[],
  measurements: { title: number; tableHead: number; rows: number[] }[],
  availableHeight: number
): IndexPage[] {
  const pages: IndexPage[] = [];
  let page: IndexPage = { right: [], left: [] };
  let column: 'right' | 'left' = 'right';
  let used = 0;
  let hasContent = false;

  const pushPage = () => {
    if (page.right.length || page.left.length) pages.push(page);
    page = { right: [], left: [] };
    column = 'right';
    used = 0;
    hasContent = false;
  };

  const nextColumn = () => {
    if (column === 'right') {
      column = 'left';
      used = 0;
      hasContent = false;
    } else {
      pushPage();
    }
  };

  groups.forEach((group, groupIndex) => {
    const groupMeasurements = measurements[groupIndex] || { title: 18, tableHead: 18, rows: [] };
    const studentHeights = groupMeasurements.rows;
    let offset = 0;
    if (!group.students.length) return;

    while (offset < group.students.length) {
      const gap = hasContent ? COLUMN_GAP_PX : 0;
      const headingCost = groupMeasurements.title + groupMeasurements.tableHead + gap;
      const remaining = availableHeight - used;
      if (remaining <= headingCost + 1) {
        nextColumn();
        continue;
      }

      let take = 0;
      let rowsHeight = 0;
      while (offset + take < group.students.length) {
        const rowHeight = studentHeights[offset + take] || 18;
        if (headingCost + rowsHeight + rowHeight > remaining) break;
        rowsHeight += rowHeight;
        take += 1;
      }

      // Always place at least one student, even if a single unusually tall row exceeds the estimate.
      if (take === 0) {
        if (hasContent) {
          nextColumn();
          continue;
        }
        take = 1;
        rowsHeight = studentHeights[offset] || 18;
      }

      page[column].push({
        className: group.schoolClass.name,
        sectionName: group.section.name,
        students: group.students.slice(offset, offset + take),
      });
      used += headingCost + rowsHeight;
      hasContent = true;
      offset += take;

      if (offset < group.students.length) nextColumn();
    }
  });

  if (page.right.length || page.left.length) pages.push(page);
  return pages;
}

const IndexTable: React.FC<{
  groups: ColumnGroup[];
  studentSequences: Record<string, number>;
}> = ({ groups, studentSequences }) => (
  <div className="flex flex-col gap-2" dir="rtl">
    {groups.map((group, groupIndex) => (
      <section key={groupIndex} className="break-inside-avoid">
        <div data-measure-title={undefined} className="rounded-sm bg-[#3156C9] px-2 py-1.5 text-center text-white font-black text-[11px] leading-4">
          {group.className} — شعبة {group.sectionName}
        </div>
        <table className="w-full border-collapse text-[9px] leading-[1.25] text-slate-900">
          <thead>
            <tr className="bg-[#EEF2FA]">
              <th className="w-[12%] border border-slate-400 px-1 py-1 text-center">ت</th>
              <th className="border border-slate-400 px-1 py-1 text-right">اسم الطالب</th>
              <th className="w-[23%] border border-slate-400 px-1 py-1 text-center">رقم القيد</th>
            </tr>
          </thead>
          <tbody>
            {group.students.map((student) => (
              <tr key={student.id}>
                <td className="border border-slate-300 px-1 py-[3px] text-center tabular-nums">
                  {getAdminStudentSequence(studentSequences, student) ?? ''}
                </td>
                <td className="border border-slate-300 px-1 py-[3px] text-right font-medium">
                  {student.name}
                </td>
                <td className="border border-slate-300 px-1 py-[3px] text-center tabular-nums">
                  {student.registrationNumber || ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    ))}
  </div>
);

export const AdminStudentIndexPrintPreview: React.FC<Props> = ({
  isOpen,
  onClose,
  academicYearName,
  schoolName,
  schoolLogo,
  groupTitle,
  groups,
  studentSequences,
}) => {
  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<IndexPage[]>([]);

  useLayoutEffect(() => {
    const root = measureRef.current;
    if (!root) return;

    const pageElement = root.querySelector<HTMLElement>('[data-measure-page]');
    const headerElement = root.querySelector<HTMLElement>('[data-measure-header]');
    const footerElement = root.querySelector<HTMLElement>('[data-measure-footer]');
    if (!pageElement || !headerElement || !footerElement) return;

    const pageStyle = window.getComputedStyle(pageElement);
    const headerStyle = window.getComputedStyle(headerElement);
    const footerStyle = window.getComputedStyle(footerElement);
    const pageHeight = pageElement.getBoundingClientRect().height;
    const verticalPadding = parseFloat(pageStyle.paddingTop) + parseFloat(pageStyle.paddingBottom);
    const headerHeight = headerElement.getBoundingClientRect().height
      + parseFloat(headerStyle.marginBottom);
    const footerHeight = footerElement.getBoundingClientRect().height
      + parseFloat(footerStyle.marginTop);
    const availableHeight = Math.max(
      80,
      pageHeight - verticalPadding - headerHeight - footerHeight - PAGE_SAFETY_PX
    );

    const measured = groups.map((_, groupIndex) => {
      const section = root.querySelector<HTMLElement>(`[data-measure-group="${groupIndex}"]`);
      if (!section) return { title: 18, tableHead: 18, rows: [] as number[] };
      const title = section.querySelector<HTMLElement>('[data-measure-title]');
      const tableHead = section.querySelector<HTMLElement>('thead');
      const rows = Array.from(section.querySelectorAll<HTMLElement>('tbody tr'))
        .map((row) => row.getBoundingClientRect().height);
      return {
        title: title?.getBoundingClientRect().height || 18,
        tableHead: tableHead?.getBoundingClientRect().height || 18,
        rows,
      };
    });

    setPages(paginateMeasuredGroups(groups, measured, availableHeight));
  }, [groups, academicYearName, schoolName, schoolLogo, groupTitle, studentSequences]);
  const totalStudents = groups.reduce((sum, group) => sum + group.students.length, 0);

  return (
    <PrintPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title={`فهرست أسماء الطلبة — ${groupTitle}`}
      subtitle={`العام الدراسي: ${academicYearName} • عدد الطلبة: ${totalStudents} • عدد الصفحات: ${pages.length}`}
      defaultOrientation="portrait"
      defaultPageSize="A4"
      availablePageSizes={['A5', 'A4', 'Letter', 'A3']}
      showPageSizeSelector={true}
      isBatchMultiPage={true}
      suggestedFileName={`فهرست_أسماء_الطلبة_${groupTitle}_${academicYearName}`}
    >
      <div
        ref={measureRef}
        aria-hidden="true"
        className="no-print pointer-events-none fixed left-[-10000px] top-0 opacity-0"
        style={{ zIndex: -1 }}
      >
        <article
          data-measure-page
          className="index-print-page box-border flex h-[297mm] w-[210mm] flex-col bg-white px-[20mm] py-[10mm]"
          style={{ position: 'relative' }}
        >
          <header data-measure-header className="mb-3 grid shrink-0 grid-cols-[1fr_2fr_1fr] items-center gap-2" dir="rtl">
            <div className="text-center leading-5"><p className="text-[11px] font-bold">إدارة</p><p className="text-[12px] font-black">{schoolName || 'اسم المدرسة'}</p></div>
            <div className="text-center leading-5"><h1 className="text-[13px] font-black">فهرست بأسماء الطلبة {groupTitle}</h1><p className="text-[10px] text-slate-600">للعام الدراسي {academicYearName}</p></div>
            <div className="flex items-center justify-end">{schoolLogo ? <img src={schoolLogo} alt="" className="h-[18mm] w-[18mm] object-contain" /> : null}</div>
          </header>
          <div className="min-h-0 flex-1" />
          <footer data-measure-footer className="mt-2 shrink-0 border-t border-slate-200 pt-1 text-center text-[9px] text-slate-500">صفحة 1 من 1</footer>
        </article>
        <div dir="rtl" className="mt-2 flex w-[83.4mm] flex-col gap-2">
          {groups.map((group, groupIndex) => (
            <section key={groupIndex} data-measure-group={groupIndex}>
              <div data-measure-title className="rounded-sm bg-[#3156C9] px-2 py-1.5 text-center text-white font-black text-[11px] leading-4">
                {group.schoolClass.name} — شعبة {group.section.name}
              </div>
              <table className="w-full border-collapse text-[9px] leading-[1.25] text-slate-900">
                <thead><tr className="bg-[#EEF2FA]">
                  <th className="w-[12%] border border-slate-400 px-1 py-1 text-center">ت</th>
                  <th className="border border-slate-400 px-1 py-1 text-right">اسم الطالب</th>
                  <th className="w-[23%] border border-slate-400 px-1 py-1 text-center">رقم القيد</th>
                </tr></thead>
                <tbody>{group.students.map((student) => (
                  <tr key={student.id}>
                    <td className="border border-slate-300 px-1 py-[3px] text-center tabular-nums">{getAdminStudentSequence(studentSequences, student) ?? ''}</td>
                    <td className="border border-slate-300 px-1 py-[3px] text-right font-medium">{student.name}</td>
                    <td className="border border-slate-300 px-1 py-[3px] text-center tabular-nums">{student.registrationNumber || ''}</td>
                  </tr>
                ))}</tbody>
              </table>
            </section>
          ))}
        </div>
      </div>
      <div className="student-grade-card-batch flex w-full flex-col gap-5 print:gap-0" dir="rtl">
        {pages.map((page, index) => (
          <article
            key={index}
            className="index-print-page student-grade-card-batch-page box-border flex h-[297mm] min-h-[297mm] w-[210mm] flex-col bg-white px-[20mm] py-[10mm] text-slate-900 shadow-[0_10px_28px_rgba(15,23,42,0.14)] print:mb-0 print:break-after-page print:shadow-none"
            dir="rtl"
          >
            <header className="mb-3 grid shrink-0 grid-cols-[1fr_2fr_1fr] items-center gap-2" dir="rtl">
              <div className="text-center leading-5">
                <p className="text-[11px] font-bold">إدارة</p>
                <p className="text-[12px] font-black">{schoolName || 'اسم المدرسة'}</p>
              </div>
              <div className="text-center leading-5">
                <h1 className="text-[13px] font-black">فهرست بأسماء الطلبة {groupTitle}</h1>
                <p className="text-[10px] text-slate-600">للعام الدراسي {academicYearName}</p>
              </div>
              <div className="flex items-center justify-end">
                {schoolLogo ? (
                  <img src={schoolLogo} alt="شعار المدرسة" className="h-[18mm] w-[18mm] object-contain" />
                ) : null}
              </div>
            </header>
            <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
              <IndexTable groups={page.right} studentSequences={studentSequences} />
              <IndexTable groups={page.left} studentSequences={studentSequences} />
            </div>
            <footer className="mt-2 shrink-0 border-t border-slate-200 pt-1 text-center text-[9px] text-slate-500">
              صفحة {index + 1} من {pages.length}
            </footer>
          </article>
        ))}
      </div>
    </PrintPreviewModal>
  );
};
