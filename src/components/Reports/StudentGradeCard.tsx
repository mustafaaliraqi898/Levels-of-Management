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
      {/* Top Section Only: 3 Parallel Horizontal Sections (Right | Center | Left) */}
      <div
        className="w-full"
        style={{
          padding: '4mm 4mm 3.5mm 4mm',
          borderBottom: '1.5px solid #DFC99B',
          boxSizing: 'border-box',
          fontFamily: "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif",
        }}
      >
        <div
          className="w-full items-center"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
            columnGap: '2.5mm',
          }}
        >
          {/* Right Section: Title + School Information (Right-aligned, vertically balanced) */}
          <div
            className="text-right flex flex-col justify-center"
            style={{ gap: '4.5px', minWidth: 0, whiteSpace: 'nowrap' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: '9.5pt',
                  lineHeight: 1.22,
                  fontWeight: 900,
                  color: '#0F172A',
                }}
              >
                بطاقات الدرجات
              </h1>
              <div
                aria-hidden="true"
                style={{
                  width: '22mm',
                  height: '1.8px',
                  backgroundColor: '#C5A15A',
                  marginTop: '2.5px',
                }}
              />
            </div>
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.32,
                fontWeight: 700,
                color: '#8C6B2A',
              }}
            >
              للمدارس المتوسطة والثانوية
            </p>
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.35,
                fontWeight: 800,
                color: '#1E293B',
                whiteSpace: 'nowrap',
              }}
            >
              {schoolManagementLabel}
            </p>
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.32,
                fontWeight: 700,
                color: '#475569',
              }}
            >
              <span style={{ color: '#64748B', fontWeight: 600 }}>العام الدراسي: </span>
              <span style={{ color: '#1E293B', fontWeight: 700 }}>{academicYearName || '—'}</span>
            </p>
          </div>

          {/* Center Section: Reserved School Logo Area (Empty when no logo exists) */}
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: '25mm',
              height: '25mm',
              margin: '0 auto',
            }}
          >
            <SchoolLogo
              logoUrl={settings.schoolLogo}
              schoolName={settings.schoolName}
              size="custom"
              className="w-[25mm] h-[25mm]"
              fallbackIcon={null}
            />
          </div>

          {/* Left Section: Student Information */}
          <div
            className="text-right flex flex-col justify-center"
            style={{ gap: '7px', minWidth: 0, paddingRight: '1.5mm', whiteSpace: 'nowrap' }}
          >
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.35,
                color: '#1E293B',
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ color: '#64748B', fontWeight: 600 }}>اسم الطالب: </span>
              <span style={{ color: '#0F172A', fontWeight: 800 }}>{student?.name || '—'}</span>
            </p>
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.32,
                color: '#1E293B',
              }}
            >
              <span style={{ color: '#64748B', fontWeight: 600 }}>الصف والشعبة: </span>
              <span style={{ color: '#1E293B', fontWeight: 700 }}>{classSectionLabel || '—'}</span>
            </p>
            <p
              style={{
                margin: 0,
                fontSize: '9.5pt',
                lineHeight: 1.35,
                color: '#1E293B',
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                flexWrap: 'nowrap',
                alignItems: 'baseline',
                columnGap: '4px',
                rowGap: '2px',
              }}
            >
              <span style={{ whiteSpace: 'nowrap' }}>
                <span style={{ color: '#64748B', fontWeight: 600 }}>التسلسل: </span>
                <span style={{ color: '#1E293B', fontWeight: 700 }}>
                  ( {seatNumberLabel} )
                </span>
              </span>
              <span style={{ whiteSpace: 'nowrap' }}>
                <span style={{ color: '#64748B', fontWeight: 600 }}>، رقم القيد: </span>
                <span style={{ color: '#1E293B', fontWeight: 700 }}>{registrationNumberLabel}</span>
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};


