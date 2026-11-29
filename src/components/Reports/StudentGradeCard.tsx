import React from 'react';
import { PaperSize, Student, AppSettings, GradeRecord, StudentComprehensiveEvaluation, Subject } from '../../types';

import { SchoolLogo } from '../Common/SchoolLogo';

export interface StudentGradeCardFinalSummary {
  isGeneralExempt: boolean;
  finalStatusText: string;
  finalStatusBadgeClass: string;
}

interface StudentGradeCardProps {
  student: Student;
  academicYearId: string;
  academicYearName?: string;
  classId: string;
  className?: string;
  sectionId: string;
  sectionName?: string;
  subjects: Subject[];
  grades: Record<string, GradeRecord>;
  evaluation: StudentComprehensiveEvaluation;
  finalStatusSummary: StudentGradeCardFinalSummary;
  settings: AppSettings;
  paperSize?: PaperSize;
  orientation?: 'portrait' | 'landscape';
}

/** A5 portrait student grade card sheet: preserves the outer gold border and renders the top header section only. */
export const StudentGradeCard: React.FC<StudentGradeCardProps> = ({
  student,
  academicYearName,
  className,
  sectionName,
  settings,
  paperSize = 'A5',
  orientation = 'portrait',
}) => {
  const rawSchoolName = (settings.schoolName || '').trim();
  const schoolManagementLabel = rawSchoolName
    ? rawSchoolName.startsWith('إدارة')
      ? rawSchoolName
      : `إدارة ${rawSchoolName}`
    : 'إدارة المدرسة';

  const classSectionLabel = [className?.trim(), sectionName?.trim() ? `(${sectionName.trim()})` : '']
    .filter(Boolean)
    .join(' ');

  const registrationNumberLabel = student?.registrationNumber?.trim() || '—';
  const seatNumberLabel =
    student?.seatNumber !== undefined && student?.seatNumber !== null ? String(student.seatNumber) : '—';

  return (
    <div
      className="student-grade-card-sheet bg-white w-full flex-1 flex flex-col"
      dir="rtl"
      style={{
        backgroundColor: '#FFFFFF',
        border: '2px solid #C5A15A',
        borderRadius: 0,
        boxSizing: 'border-box',
        boxShadow: 'none',
        margin: 0,
        padding: 0,
        width: '100%',
        minHeight: 0,
      }}
      data-paper-size={paperSize}
      data-orientation={orientation}
    >
      {/* Header: three balanced columns with a compact center logo block */}
      <div
        className="w-full"
        style={{
          padding: '3mm 4mm',
          borderBottom: '1.5px solid #DFC99B',
          boxSizing: 'border-box',
          fontFamily: "'Zahra Arabic Bold', 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif",
          color: '#000000',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
            columnGap: '2mm',
            alignItems: 'center',
          }}
        >
          {/* Right card */}
          <div style={{ textAlign: 'right', minWidth: 0, whiteSpace: 'nowrap', fontSize: '8.5pt', lineHeight: 1.4, fontWeight: 400 }}>
            <div>إدارة</div>
            <div>إعدادية داقوق للبنين</div>
          </div>

          {/* Center card: title above logo */}
          <div style={{ width: '31mm', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1mm' }}>
            <div style={{ fontSize: '8.5pt', lineHeight: 1.25, fontWeight: 400, textAlign: 'center', whiteSpace: 'nowrap' }}>
              بطاقات الدرجات للعام {academicYearName || '2026-2027'}
            </div>
            <div style={{ width: '25mm', height: '23mm', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <SchoolLogo
                logoUrl={settings.schoolLogo}
                schoolName={settings.schoolName}
                size="custom"
                className="w-[25mm] h-[23mm]"
                fallbackIcon={null}
              />
            </div>
          </div>

          {/* Left card: student details */}
          <div style={{ textAlign: 'right', minWidth: 0, whiteSpace: 'nowrap', fontSize: '8.5pt', lineHeight: 1.5, fontWeight: 400 }}>
            <div>اسم الطالب: {student?.name || '—'}</div>
            <div>الصف والشعبة: {classSectionLabel || '—'}</div>
            <div>التسلسل: ( {seatNumberLabel} ) ، رقم القيد: ( {registrationNumberLabel} )</div>
          </div>
        </div>
      </div>
    </div>
  );
};


