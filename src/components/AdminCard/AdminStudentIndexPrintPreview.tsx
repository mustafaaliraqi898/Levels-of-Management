import React, { useMemo } from 'react';
import { Student, SchoolClass, Section } from '../../types';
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

const ROWS_PER_COLUMN = 46;

function paginateGroups(groups: IndexSectionGroup[]): IndexPage[] {
  const pages: IndexPage[] = [];
  let page: IndexPage = { right: [], left: [] };
  let column: 'right' | 'left' = 'right';
  let used = 0;

  const pushPage = () => {
    pages.push(page);
    page = { right: [], left: [] };
    column = 'right';
    used = 0;
  };

  const nextColumn = () => {
    if (column === 'right') {
      column = 'left';
      used = 0;
    } else {
      pushPage();
    }
  };

  groups.forEach((group) => {
    const orderedStudents = group.students.slice();
    let offset = 0;
    let firstChunk = true;

    if (orderedStudents.length === 0) return;

    while (offset < orderedStudents.length) {
      if (used >= ROWS_PER_COLUMN) nextColumn();
      const remaining = ROWS_PER_COLUMN - used;
      // A section heading consumes one row; repeat it when a section continues on another column/page.
      if (remaining < 2) {
        nextColumn();
        continue;
      }
      const take = Math.min(orderedStudents.length - offset, remaining - 1);
      const target = page[column];
      target.push({
        className: group.schoolClass.name,
        sectionName: group.section.name,
        students: orderedStudents.slice(offset, offset + take),
      });
      used += take + 1;
      offset += take;
      firstChunk = false;
      if (offset < orderedStudents.length) nextColumn();
    }
    void firstChunk;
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
        <div className="rounded-sm bg-[#3156C9] px-2 py-1.5 text-center text-white font-black text-[11px] leading-4">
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
                  {studentSequences[student.id] ?? ''}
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
  const pages = useMemo(() => paginateGroups(groups), [groups]);
  const totalStudents = groups.reduce((sum, group) => sum + group.students.length, 0);

  return (
    <PrintPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title={`فهرست أسماء الطلبة — ${groupTitle}`}
      subtitle={`العام الدراسي: ${academicYearName} • عدد الطلبة: ${totalStudents} • عدد الصفحات: ${pages.length}`}
      defaultOrientation="portrait"
      defaultPageSize="A4"
      availablePageSizes={['A4']}
      showPageSizeSelector={false}
      isBatchMultiPage={true}
      suggestedFileName={`فهرست_أسماء_الطلبة_${groupTitle}_${academicYearName}`}
    >
      <div className="flex w-full flex-col gap-5 print:gap-0" dir="rtl">
        {pages.map((page, index) => (
          <article
            key={index}
            className="index-print-page box-border flex h-[297mm] min-h-[297mm] w-[210mm] flex-col bg-white px-[9mm] py-[8mm] text-slate-900 shadow-[0_10px_28px_rgba(15,23,42,0.14)] print:mb-0 print:break-after-page print:shadow-none"
            dir="rtl"
          >
            <header className="mb-3 grid shrink-0 grid-cols-[1fr_2fr_1fr] items-center gap-2 text-center" dir="rtl">
              <div className="text-right leading-5">
                <p className="text-[11px] font-bold">إدارة</p>
                <p className="text-[12px] font-black">{schoolName || 'اسم المدرسة'}</p>
              </div>
              <div className="text-center leading-5">
                <h1 className="text-[14px] font-black">فهرست بأسماء الطلبة</h1>
                <p className="text-[11px] font-bold">{groupTitle}</p>
                <p className="text-[10px] text-slate-600">للعام الدراسي {academicYearName}</p>
              </div>
              <div className="flex items-center justify-start">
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
