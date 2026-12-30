export type GradeStage = 'term1' | 'midterm' | 'term2' | 'final' | 'second_round';

export type ResultGradeType =
  | 'term1Score'              // درجة الفصل الأول
  | 'midtermScore'            // درجة نصف السنة
  | 'term2Score'              // درجة الفصل الثاني
  | 'termYearlyScore'         // درجة السعي السنوي
  | 'finalExamScore'          // درجة الامتحان النهائي
  | 'finalScore'              // الدرجة النهائية (الدور الأول)
  | 'secondRoundFinalScore';  // الدرجة النهائية بعد الإكمال

export type RoundingRule = 
  | 'standard'     // تقريب رياضي لأقرب عدد صحيح (>= 0.5 للأعلى)
  | 'ceil'         // جبر الكسر لصالح الطالب (أي كسر يرفع للأعلى)
  | 'floor'        // حذف الكسور بدون تقريب
  | 'one_decimal'  // إبقاء كسر عشري واحد
  | 'two_decimals'; // إبقاء كسرين عشريين

export interface AcademicYear {
  id: string;
  name: string; // e.g., "2026–2027"
  isCurrent: boolean;
}

export type SchoolClassType = 'non_final' | 'final'; // 'non_final' (صف غير منتهي) | 'final' (صف منتهي)

export interface SchoolClass {
  id: string;
  name: string; // e.g., "الخامس العلمي"
  stage: string; // "إعدادي", "متوسط", "ابتدائي"
  classType?: SchoolClassType; // نوع الصف الدراسي: صف غير منتهي أو صف منتهي
  order: number;
  academicYearId?: string; // العام الدراسي التابع له الصف
  isArchived?: boolean; // هل الصف مؤرشف/مغلق للمحافظة على سجلاته التاريخية
}

export interface Section {
  id: string;
  classId: string;
  name: string; // e.g., "أ", "ب", "ج"
}

export interface Subject {
  id: string;
  classId: string;
  name: string; // e.g., "الرياضيات", "اللغة العربية"
  maxScore: number; // default: 100
  passScore: number; // default: 50
  order: number;
}

export type StudentStatus = 'regular' | 'affiliated'; // 'regular' (منتظم) | 'affiliated' (انتساب)

export interface Student {
  id: string;
  name: string; // اسم الطالب
  registrationNumber?: string; // رقم القيد
  fatherPhone?: string; // رقم هاتف الأب
  birthDate?: string; // تاريخ التولد (YYYY-MM-DD)
  seatNumber: number; // الرقم التسلسلي / الامتحاني
  nationalId?: string; // الرقم الوطني (للتوافق القديم)
  academicYearId: string;
  classId: string;
  sectionId: string;
  gender?: 'male' | 'female';
  status?: StudentStatus; // حالة الطالب: منتظم أو انتساب
  notes?: string;
  isGeneralExempt?: boolean; // مشمول بالإعفاء العام
  individualExemptions?: string[]; // مصفوفة بالمواد المعفى منها فردياً (subjectId)
}

export interface GradeAuditEntry {
  field: 'term1Score' | 'midtermScore' | 'term2Score' | 'finalExamScore' | 'secondRoundScore';
  fieldArabic: string;
  oldValue: number | null;
  newValue: number | null;
  timestamp: string;
  reason?: string;
}

export interface GradeRecord {
  id: string; // `${academicYearId}_${classId}_${sectionId}_${subjectId}_${studentId}`
  academicYearId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  studentId: string;
  
  // Official Arabic columns
  term1Score: number | null;              // درجة الفصل الأول
  midtermScore: number | null;            // درجة نصف السنة
  term2Score: number | null;              // درجة الفصل الثاني
  termYearlyScore: number | null;         // درجة السعي السنوي (محسوبة تلقائياً)
  finalExamScore: number | null;          // درجة الامتحان النهائي (الدور الأول)
  finalScore: number | null;              // الدرجة النهائية (الدور الأول، محسوبة تلقائياً)

  // الدور الثاني والإكمال
  secondRoundScore: number | null;        // درجة الإكمال (امتحان الدور الثاني)
  secondRoundFinalScore: number | null;   // الدرجة النهائية بعد الإكمال (السعي + الإكمال ÷ 2)
  secondRoundDate?: string;               // تاريخ ووقت رصد درجة الإكمال

  // الإعفاء الفردي
  isIndividualExempt?: boolean;           // مشمول بالإعفاء الفردي في هذه المادة

  lastUpdated: string;
  auditHistory?: GradeAuditEntry[];
}

export interface AcademicYearDecisionSettings {
  academicYearId: string;
  maxFailedSubjectsAllowed: number;              // عدد دروس الرسوب المسموح بها (الافتراضي: 4 مواد)
  primaryAssistanceMarks: number;                // درجات المساعدة الوزارية الرئيسية (الافتراضي: 10 درجات)
  secondRoundAdditionalAssistanceMarks: number;  // درجات المساعدة الوزارية الإضافية بعد الدور الثاني (الافتراضي: 0 درجات)
  notes?: string;                                // ملاحظات الإعدادات
  updatedAt?: string;
}

export interface AssistanceMarkConfig {
  id: string;
  name: string; // اسم درجة المساعدة
  marks: number; // مقدار الدرجة
  isActive: boolean; // التفعيل والتعطيل
  applyToGradeEntry: boolean; // تطبيق درجة المساعدة على السعي السنوي في قسم إدخال الدرجات
  conditions?: Record<string, unknown>; // بنية قابلة للتوسع لإضافة شروط إضافية مستقبلاً
}

export interface MinisterialEligibilitySettings {
  academicYearId: string;
  classId: string;
  maxAllowedMakeupSubjects: number; // عدد الدروس المسموح بالإكمال بها (الافتراضي: 3)
  assistanceMarks: AssistanceMarkConfig[];
  updatedAt?: string;
}

export interface MinisterialAssistanceGrant {
  id: string; // `${academicYearId}_${classId}_${sectionId}_${studentId}_${subjectId}_${assistanceId}`
  academicYearId: string;
  classId: string;
  sectionId: string;
  studentId: string;
  subjectId: string;
  assistanceId: string;
  marksApplied: number;
  grantedAt: string;
}

export interface SubjectEvaluation {
  subject: Subject;
  term1Score: number | null;
  midtermScore: number | null;
  term2Score: number | null;
  termYearlyScore: number | null;
  finalExamScore: number | null;
  
  // الدور الأول
  rawFinalScore: number | null;
  isGeneralExempt: boolean;
  isIndividualExempt: boolean;
  isExempt: boolean;
  
  // المساعدة الرئيسية (الدور الأول)
  primaryAssistanceApplied: number;
  finalScoreAfterPrimaryAssistance: number | null;
  passed1stRound: boolean;
  
  // الدور الثاني والإكمال
  isMakeUpEligible: boolean;
  secondRoundScore: number | null;
  secondRoundFinalScore: number | null;
  secondRoundDate?: string;
  
  // المساعدة الإضافية والمتبقية بعد الدور الثاني
  secondRoundAssistanceApplied: number;
  finalScoreAfterSecondRoundAssistance: number | null;
  passedFinal: boolean;
  
  // الدرجة المعروضة النهائية
  effectiveFinalScore: number | null;
}

export interface StudentComprehensiveEvaluation {
  student: Student;
  academicYearId: string;
  isComplete1stRound: boolean;
  
  isGeneralExempt: boolean;
  
  // نتائج الدور الأول
  failedCountBeforeAssistance: number;
  primaryAssistanceUsed: number;
  primaryAssistanceRemaining: number;
  failedCountAfterPrimaryAssistance: number;
  status1stRound: 'ناجح' | 'مكمّل' | 'راسب' | 'غير مكتمل' | 'ناجح — إعفاء عام' | 'معفى عام';
  /** حقل إضافي بديل للتوافق البرمجي */
  statusBeforeSecondRound?: 'ناجح' | 'مكمّل' | 'راسب' | 'غير مكتمل' | 'ناجح — إعفاء عام' | 'معفى عام';
  
  // نتائج الدور الثاني والمساعدة الإضافية
  totalAssistancePoolSecondRound: number;
  secondRoundAssistanceUsed: number;
  secondRoundAssistanceRemaining: number;
  hasSecondRoundScores: boolean;
  failedCountFinal: number;
  statusFinal: 'ناجح' | 'مكمّل' | 'راسب' | 'غير مكتمل' | 'ناجح — إعفاء عام' | 'معفى عام';
  
  // عمود الملاحظات
  notes: 'ناجح' | 'مكمّل' | 'راسب' | 'ناجح — إعفاء عام' | 'غير مكتمل' | 'معفى عام';
  
  subjects: Record<string, SubjectEvaluation>;
  subjectsList: SubjectEvaluation[];
}

export type { ThemeMode, ThemeStyle } from '../theme/themeTokens';

export interface AppSettings {
  schoolName: string;
  directorName: string;
  examCommitteeHead: string;
  city: string;
  roundingRule: RoundingRule;
  maxScoreDefault: number;
  passScoreDefault: number;
  confirmPreviousTermEdits: boolean;
  theme: 'dark' | 'light';
  numeralStyle?: 'western' | 'arabic'; // طريقة عرض الأرقام: إنكليزية (123) أو عربية (١٢٣)
  schoolLogo?: string; // Base64 data URL for school logo
  kuficLogo?: string; // Base64 data URL for school Kufic geometric logo
  backupPath?: string; // Custom path for automated and manual backups
  isAccessCodeConfigured?: boolean; // هل تم إنشاء رمز الدخول مسبقاً
  accessCodeHash?: string; // هاش رمز الدخول المشفر
  accessCodeSalt?: string; // الملح المستخدم في تشفير الرمز
  accessCodeCreatedAt?: string; // تاريخ إنشاء رمز الدخول
}

export interface ExemptionSettings {
  academicYearId: string;
  generalMinAverage: number;      // Default: 85
  generalMinSubjectScore: number; // Default: 75
  enableGeneralJabr: boolean;     // Enable applying school rounding rule to evaluation average
  isGeneralExemptionEnabled: boolean;
  individualMinScore: number;     // Default: 90
  isIndividualExemptionEnabled: boolean;
  isConfigured: boolean;          // Whether settings were explicitly reviewed and saved
  updatedAt?: string;
}

export interface IndividualExemptionSubjectResult {
  subjectId: string;
  subjectName: string;
  yearlyScore: number | null;
  requiredScore: number;
  status: 'مستحق للإعفاء الفردي' | 'غير مستحق' | 'غير مكتمل';
  meetsScoreCondition?: boolean;
  isExemptionEnabled?: boolean;
  diagnosticReason?: string;
}

export interface GeneralExemptionResult {
  student: Student;
  rawAverage: number | null;        // Exact raw average
  evaluatedAverage: number | null;  // Average after applying Jabr if enabled
  appliedJabr: boolean;             // True if jabr was enabled and affected or evaluated
  minSubjectScore: number | null;   // Lowest yearly term score across subjects
  lowestSubjectName?: string;       // Name of subject with lowest score
  isComplete: boolean;              // True if all subjects have yearly scores
  status: 'معفى عام' | 'غير مشمول' | 'غير مكتمل';
  reason: string;                   // Explanation of status
  individualResults: IndividualExemptionSubjectResult[];
  subjectsBelowMin?: { subjectId: string; subjectName: string; score: number }[];
  isNearEligible?: boolean;         // True if meets average condition with strictly 1 or 2 subjects < minScore
}

export type UserRole = 'admin' | 'teacher' | 'user';

export interface UserAccount {
  id: string;
  username: string;
  fullName?: string; // اسم المدرس أو المستخدم الكامل
  passwordHash?: string;
  salt?: string;
  role: UserRole;
  isActive: boolean;
  email?: string; // بريد إلكتروني خاص بحسابات الأدمن لاستعادة كلمة المرور
  mustChangePassword?: boolean;
  createdAt: string;
  lastLogin?: string;
}

export interface TeacherAssignment {
  id: string;
  teacherId: string;
  classId: string;
  sectionId: string; // can be empty string if no section
  subjectId: string;
  academicYearId: string;
  createdAt: string;
}

export interface TeacherWorkspaceAssignment extends TeacherAssignment {
  academicYearName: string;
  className: string;
  sectionName: string;
  subjectName: string;
  maxScore: number;
  passScore: number;
}

export interface TeacherWorkspaceData {
  teacher: {
    id: string;
    username: string;
    fullName: string;
    mustChangePassword: boolean;
    gradeEntryEnabled?: boolean;
  };
  assignments: TeacherWorkspaceAssignment[];
}

export interface ConnectedTeacherPresence {
  teacherId: string;
  username: string;
  fullName: string;
  status: 'connected';
  isConnected: true;
  connectedAt: string;
  lastSeenAt: string;
  gradeEntryEnabled: boolean;
}

export interface ConnectedTeachersResponse {
  items: ConnectedTeacherPresence[];
  summary: { totalConnected: number; allowedEntryCount: number; stoppedEntryCount: number };
  updatedAt: string;
}

export interface AuthSession {
  user: {
    id: string;
    username: string;
    fullName?: string;
    role: UserRole;
    email?: string;
    mustChangePassword?: boolean;
  };
  token: string;
  loginTime: string;
}

export type CertificateElementKey =
  | 'officialLogo'
  | 'kuficLogo'
  | 'studentName'
  | 'academicYear'
  | 'directorName';

export interface CertificateElementConfig {
  x: number; // percentage from left (0 to 100)
  y: number; // percentage from top (0 to 100)
  width?: number; // percentage width of certificate canvas (e.g. 10%)
  height?: number; // percentage height or auto
  fontSize?: number; // font size in px at design base 1123px width
  fontWeight?: 'normal' | 'bold' | 'black';
  fontColor?: string; // hex color e.g. '#0f172a'
  fontFamily?: string; // 'Cairo' | 'Tajawal' | 'Amiri'
  textAlign?: 'center' | 'right' | 'left';
  visible: boolean;
}

export interface CertificateTemplateConfig {
  templateImage?: string; // Base64 data URL of uploaded background template
  elements: {
    officialLogo: CertificateElementConfig;
    kuficLogo: CertificateElementConfig;
    studentName: CertificateElementConfig;
    academicYear: CertificateElementConfig;
    directorName: CertificateElementConfig;
  };
  lastUpdated?: string;
}

export type StudentCardElementType = 'text' | 'dynamic' | 'logo' | 'shape';

export type StudentCardDynamicField =
  | 'studentName'
  | 'className'
  | 'sectionName'
  | 'classAndSection'
  | 'seatNumber'
  | 'registrationNumber'
  | 'academicYear'
  | 'schoolName'
  | 'directorName'
  | 'adminSequence'
  | 'subjectName'
  | 'studentCount'
  | 'maxScore'
  | 'examCommitteeHead';

export type StudentCardZone = 'header' | 'footer';

export type StudentCardShapeKind = 'line' | 'rect' | 'frame';

export type StudentCardFillMode = 'transparent' | 'solid' | 'gradient';

export interface StudentCardGradientStop {
  color: string;
  position: number; // 0 to 100
}

export interface StudentCardGradientConfig {
  type: 'linear';
  angle: number; // degrees 0 to 360
  stops: StudentCardGradientStop[];
}

export type StudentCardFontWeight =
  | '300'
  | '400'
  | '500'
  | '600'
  | '700'
  | '800'
  | '900'
  | 'normal'
  | 'bold'
  | 'black';

export interface StudentCardTextRunStyle {
  fontFamily?: string;
  fontSize?: number; // in pt
  fontWeight?: StudentCardFontWeight;
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline' | 'line-through' | 'underline line-through';
  fontColor?: string; // validated HEX color
}

export interface StudentCardTextRun {
  text: string;
  style?: StudentCardTextRunStyle;
}

export interface StudentCardRichLine {
  align?: 'right' | 'center' | 'left';
  direction?: 'rtl' | 'ltr';
  runs: StudentCardTextRun[];
}

export interface StudentCardElement {
  id: string;
  type: StudentCardElementType;
  zone?: StudentCardZone;
  x: number; // % from left (0 to 100)
  y: number; // % from top (0 to 100)
  width: number; // % of sheet width
  height: number; // % of sheet height
  zIndex: number;
  visible?: boolean;
  opacity?: number;

  // Text & Dynamic content
  text?: string;
  richText?: StudentCardRichLine[];
  dynamicField?: StudentCardDynamicField;
  prefixLabel?: string;
  suffixLabel?: string;

  // Typography
  fontFamily?: string;
  fontSize?: number; // in pt
  fontWeight?: StudentCardFontWeight;
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline' | 'line-through' | 'underline line-through';
  fontColor?: string;
  textAlign?: 'right' | 'center' | 'left';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  direction?: 'rtl' | 'ltr';
  lineHeight?: number;
  letterSpacing?: number; // px, 0 preserves Arabic ligatures

  // Logo
  preserveAspectRatio?: boolean;
  embeddedLogoDataUrl?: string;

  // Shape / Line
  shapeKind?: StudentCardShapeKind;
  lineOrientation?: 'horizontal' | 'vertical';
  strokeColor?: string;
  strokeWidth?: number; // px
  strokeOpacity?: number; // 0 to 1 (default 1)
  strokeStyle?: 'solid' | 'dashed' | 'dotted';
  fillMode?: StudentCardFillMode;
  fillColor?: string;
  fillGradient?: StudentCardGradientConfig;
  borderRadius?: number; // px
}

export type StudentCardColumnDataSource =
  | 'subject'
  | 'term1'
  | 'midterm'
  | 'term2'
  | 'yearly'
  | 'finalExam'
  | 'final'
  | 'makeup'
  | 'finalAfterMakeup'
  | 'result'
  | 'notes';

export interface StudentCardDynamicColumn {
  id: string;
  dataSource: StudentCardColumnDataSource;
  label: string;
  widthMm: number;
  isVerticalHeader?: boolean;
  verticalHeaderDirection?: 'normal' | 'opposite';
  align?: 'right' | 'center' | 'left';
  fontSizePt?: number;
  bgColor?: string;
  textColor?: string;
}

export interface StudentCardDynamicRow {
  id: string;
  rowType: 'subject' | 'custom';
  subjectId?: string;
  subjectName?: string;
  label: string;
  heightMm?: number | null;
  bgColor?: string;
  textColor?: string;
  customCells?: Record<string, string>;
}

export type StudentCardTableColumnKey =
  | 'subject'
  | 'term1'
  | 'midterm'
  | 'term2'
  | 'yearly'
  | 'finalExam'
  | 'final'
  | 'notes';

export interface StudentCardTableConfig {
  columns?: StudentCardDynamicColumn[];
  rows?: StudentCardDynamicRow[];
  rowsScopeClassId?: string;
  columnWidthsMm?: Partial<Record<StudentCardTableColumnKey, number>>;
  tableWidthPercent?: number | null; // 40 to 100 (% of available paper width), default 100
  tableHorizontalAlign?: 'center' | 'right' | 'left'; // default 'center'
  textAlign?: 'right' | 'center' | 'left'; // default 'center'
  subjectTextAlign?: 'right' | 'center' | 'left'; // default 'right'
  subjectKashidaEnabled?: boolean; // تفعيل الكشيدة لأسماء المواد في بطاقة الطالب الفردية (معطلة افتراضياً)
  headerRowHeightMm?: number | null;
  headerTextWrap?: boolean; // default true
  verticalHeaderDirection?: 'normal' | 'opposite'; // default 'normal' (opposite rotates 180deg for alternative slanted angle)
  tableFontFamily?: string | null; // installed device font for the grades table
  tableBaseFontSizePt?: number | null; // general font size in pt
  headerFontSizePt?: number | null; // optional independent header font size in pt
  subjectFontSizePt?: number | null; // optional independent subject name font size in pt
  gradeFontSizePt?: number | null; // optional independent grade cell font size in pt
  notesFontSizePt?: number | null; // optional independent notes column font size in pt
  bodyRowHeightMode?: 'auto' | 'uniform';
  uniformRowHeightMm?: number | null;
  customRowHeightsMm?: Record<string, number>;
  subjectSpacingEnabled?: boolean; // ترك مسافة إضافية حول النص في عمود المادة
  subjectSpacingMode?: 'before' | 'after'; // موضع المسافة: قبل النص أو بعده
  subjectSpacingCm?: number | null; // مقدار المسافة بالسنتيمتر (مثل 0.1, 0.2, 0.3, 0.5)
  result1stRoundTypography?: {
    fontFamily?: string | null;
    fontSizePt?: number | null;
    fontStyle?: 'normal' | 'bold' | 'italic' | 'bold-italic';
    textColor?: string | null;
  };
  result2ndRoundTypography?: {
    fontFamily?: string | null;
    fontSizePt?: number | null;
    fontStyle?: 'normal' | 'bold' | 'italic' | 'bold-italic';
    textColor?: string | null;
  };
}

export interface StudentCardDesignMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StudentCardTemplateConfig {
  elements: StudentCardElement[];
  designMarginsMm?: StudentCardDesignMarginsMm; // independent page design margins in mm (default 0 on all sides)
  showOuterBorder?: boolean; // legacy deprecated field (ignored; frames are free-form elements)
  headerHeightPercent?: number; // % of sheet height reserved for top design zone (default 25)
  footerHeightPercent?: number; // % of sheet height reserved for bottom design zone (default 20)
  tableHeaderBgColor?: string; // background color for fixed grades table header
  tableHeaderBgColorsByClass?: Record<string, string>; // optional per-class header background color (classId -> hex color)
  tableHeaderTextColor?: string; // optional independent text color for fixed grades table header
  tableConfig?: StudentCardTableConfig; // dimensions & layout configuration for middle grades table
  lastUpdated?: string;
  version?: number;
}

export interface ExportedStudentCardTemplateFile {
  appType: 'school-grades-manager-student-card-template';
  formatVersion: 1;
  exportedAt: string;
  paperHint?: {
    paperSize: PaperSize;
    orientation: 'portrait' | 'landscape';
  };
  requiredFonts: string[];
  embeddedSchoolLogo?: string;
  templateConfig: StudentCardTemplateConfig;
}

export interface ExportedAdminCardTemplateFile {
  appType: 'school-grades-manager-admin-card-template';
  formatVersion: 1;
  exportedAt: string;
  paperHint?: {
    paperSize: PaperSize;
    orientation: 'portrait' | 'landscape';
  };
  requiredFonts: string[];
  embeddedSchoolLogo?: string;
  templateConfig: StudentCardTemplateConfig;
}

export interface AdminCardSequenceOrderConfig {
  academicYearId: string;
  nonFinalSectionIds: string[];
  finalSectionIds: string[];
  /** Custom student ordering per section, keyed by `${classId}__${sectionId}` with ordered student IDs */
  studentOrdersBySection?: Record<string, string[]>;
  updatedAt?: string;
}

export type TeacherGradeRecordGradeColumnKey =
  | 'term1'
  | 'midterm'
  | 'term2'
  | 'yearly'
  | 'finalExam'
  | 'final'
  | 'makeup'
  | 'finalAfterMakeup'
  | 'notes';

export type TeacherGradeRecordColumnKey =
  | 'index'
  | 'studentName'
  | TeacherGradeRecordGradeColumnKey;

export interface TeacherGradeRecordColumnConfig {
  id: string;
  key: TeacherGradeRecordColumnKey;
  label: string;
  widthMm: number;
  isVerticalHeader?: boolean;
  verticalHeaderDirection?: 'normal' | 'opposite';
  align?: 'right' | 'center' | 'left';
  visible: boolean;
  locked?: boolean;
  bgColor?: string;
  textColor?: string;
}

export interface TeacherGradeRecordRowConfig {
  id: string;
  rowType: 'student' | 'custom';
  studentId?: string;
  studentName?: string;
  label?: string;
  customIndex?: string;
  heightMm?: number | null;
  bgColor?: string;
  textColor?: string;
  customCells?: Partial<Record<TeacherGradeRecordColumnKey, string>>;
}

export interface TeacherGradeRecordTableConfig {
  columns: TeacherGradeRecordColumnConfig[];
  visibleGradeColumns: Partial<Record<TeacherGradeRecordGradeColumnKey, boolean>>;
  uniformGradeColumnWidthMm?: number | null;
  rows?: TeacherGradeRecordRowConfig[];
  rowsScopeKey?: string;
  tableWidthPercent?: number | null;
  tableHorizontalAlign?: 'center' | 'right' | 'left';
  headerRowHeightMm?: number | null;
  headerTextWrap?: boolean;
  verticalHeaderDirection?: 'normal' | 'opposite'; // default 'normal' (opposite rotates 180deg for alternative slanted angle)
  tableFontFamily?: string | null;
  tableBaseFontSizePt?: number | null;
  headerFontSizePt?: number | null;
  indexFontSizePt?: number | null;
  studentNameFontSizePt?: number | null;
  autoFitStudentName?: boolean;
  gradeFontSizePt?: number | null;
  bodyRowHeightMode?: 'auto' | 'uniform';
  uniformRowHeightMm?: number | null;
  customRowHeightsMm?: Record<string, number>;
  showStatusTones?: boolean;
}

export interface TeacherGradeRecordTemplateConfig {
  elements: StudentCardElement[];
  designMarginsMm?: StudentCardDesignMarginsMm;
  headerHeightPercent?: number;
  footerHeightPercent?: number;
  tableHeaderBgColor?: string;
  tableHeaderTextColor?: string;
  tableConfig?: TeacherGradeRecordTableConfig;
  lastUpdated?: string;
  version?: number;
}

export interface ExportedTeacherGradeRecordTemplateFile {
  appType: 'school-grades-manager-teacher-grade-record-template';
  formatVersion: 1;
  exportedAt: string;
  paperHint?: {
    paperSize: PaperSize;
    orientation: 'portrait' | 'landscape';
  };
  requiredFonts: string[];
  embeddedSchoolLogo?: string;
  templateConfig: TeacherGradeRecordTemplateConfig;
}

export interface DecisionGrantRecord {
  id: string; // `${academicYearId}_${classId}_${sectionId}_${studentId}_${subjectId}_${round}`
  academicYearId: string;
  classId: string;
  sectionId: string;
  studentId: string;
  subjectId: string;
  round: 'round1' | 'round2';
  originalScore: number;           // الدرجة النهائية الأصلية قبل القرار
  appliedMarks: number;            // مقدار المساعدة الممنوحة (تصل إلى 50)
  finalScoreAfterDecision: number; // الدرجة بعد القرار (درجة النجاح 50)
  requiredPassScore: number;       // درجة النجاح المطلوبة (50)
  grantedAt: string;               // تاريخ ووقت المنح
  grantedBy?: string;              // اسم المدير المانح
  notes?: string;
}

export interface StudentPromotionBatchLog {
  id: string;
  date: string;
  sourceYearId: string;
  sourceYearName: string;
  targetYearId: string;
  targetYearName: string;
  promotedCount: number;
  repeatingCount: number;
  graduatedCount: number;
  excludedCount: number;
  totalProcessedCount: number;
  executedBy?: string;
}

export type ActivityActionType = 'create' | 'update' | 'delete';

export type ActivitySectionKey =
  | 'students'
  | 'classes'
  | 'sections'
  | 'subjects'
  | 'grades'
  | 'decision_marks'
  | 'ministerial_eligibility'
  | 'exemption'
  | 'academic_years'
  | 'student_promotion'
  | 'templates'
  | 'users'
  | 'settings'
  | 'backup';

export interface ActivityChangeField {
  field: string;
  label: string;
  oldValue?: string | number | boolean | null;
  newValue?: string | number | boolean | null;
}

export interface SystemActivityLog {
  id: string;
  actorId?: string;
  actorUsername: string;
  actorRole?: UserRole | 'system';
  actionType: ActivityActionType;
  sectionKey: ActivitySectionKey;
  sectionLabel: string;
  entityType: string;
  entityId?: string;
  entityName: string;
  description: string;
  timestamp: string;
  changes?: ActivityChangeField[];
  metadata?: {
    academicYearName?: string;
    className?: string;
    sectionName?: string;
    subjectName?: string;
    studentName?: string;
    gradeFieldLabel?: string;
    batchCount?: number;
    count?: number;
    [key: string]: unknown;
  };
}

export type ActivityLogPageSize = 20 | 50 | 100;

export interface ActivityLogQueryParams {
  page?: number;
  pageSize?: ActivityLogPageSize;
  search?: string;
  actorUsername?: string;
  actionType?: 'all' | ActivityActionType;
  sectionKey?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface ActivityLogPageResult {
  items: SystemActivityLog[];
  totalFiltered: number;
  page: number;
  pageSize: ActivityLogPageSize;
  totalPages: number;
  stats: {
    total: number;
    createCount: number;
    updateCount: number;
    deleteCount: number;
  };
  actors: string[];
}

export type NotificationSeverity = 'warning' | 'info' | 'success' | 'danger';

export interface SystemNotification {
  id: string;
  issueKey: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  targetTab: ActiveTab;
  isRead: boolean;
  isResolved?: boolean;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  readAt?: string;
}

export type PassRateSortOption = 'order' | 'highest_pass' | 'lowest_pass';

export type SubjectPassRateTier = 'high' | 'medium' | 'low' | 'no_data';

export interface SubjectPassRateRow {
  subject: Subject;
  totalStudents: number;
  completedCount: number;
  passedCount: number;
  failedCount: number;
  incompleteCount: number;
  passRate: number | null;
  failRate: number | null;
  averageScore: number | null;
  tier: SubjectPassRateTier;
}

export interface PassRatesSummary {
  totalStudents: number;
  totalExpectedGrades: number;
  totalCompletedGrades: number;
  totalPassedGrades: number;
  totalFailedGrades: number;
  totalIncompleteGrades: number;
  overallPassRate: number | null;
  overallFailRate: number | null;
  lowPassSubjectsCount: number;
}

export interface PassRatesReportResult {
  rows: SubjectPassRateRow[];
  summary: PassRatesSummary;
}

export type PeriodTrendStatus = 'improved' | 'declined' | 'stable' | 'insufficient';

export interface TermComparisonPeriodCell {
  period: ResultGradeType;
  passRate: number | null;
  failRate: number | null;
  completedCount: number;
  passedCount: number;
  failedCount: number;
  incompleteCount: number;
}

export interface TermTransitionDelta {
  fromPeriod: ResultGradeType;
  toPeriod: ResultGradeType;
  deltaPoints: number;
}

export interface TermComparisonRow {
  subject: Subject;
  totalStudents: number;
  cells: Record<ResultGradeType, TermComparisonPeriodCell>;
  firstAvailablePeriod: ResultGradeType | null;
  lastAvailablePeriod: ResultGradeType | null;
  changePoints: number | null;
  trendStatus: PeriodTrendStatus;
  trendDescription: string;
  transitions: TermTransitionDelta[];
}

export interface TermComparisonSummary {
  totalSubjects: number;
  improvedCount: number;
  declinedCount: number;
  stableCount: number;
  insufficientCount: number;
  topImprovedSubject: { name: string; points: number } | null;
  topDeclinedSubject: { name: string; points: number } | null;
}

export interface TermComparisonResult {
  selectedPeriods: ResultGradeType[];
  rows: TermComparisonRow[];
  summary: TermComparisonSummary;
}

export type ActiveTab = 
  | 'dashboard'
  | 'years'
  | 'classes'
  | 'students'
  | 'subjects'
  | 'teachers_management'
  | 'grade_entry'
  | 'decision_marks'
  | 'results'
  | 'subject_pass_rates'
  | 'term_comparison'
  | 'exemption'
  | 'exemption_prediction'
  | 'reports'
  | 'admin_grade_card'
  | 'teacher_grade_record'
  | 'certificate_template'
  | 'exam_slips'
  | 'student_promotion'
  | 'ministerial_eligibility'
  | 'activity_logs'
  | 'backup'
  | 'settings';

export type LicenseType = 'permanent' | 'trial';
export type LicenseEdition = 'perpetual' | 'trial';

export interface LicenseStatus {
  activated: boolean;
  deviceCode: string;
  licenseId?: string;
  issuedAt?: string;
  edition?: LicenseEdition;
  licenseType?: LicenseType;
  durationDays?: number | null;
  trialStartedAt?: string | null;
  expiresAt?: string | null;
  remainingDays?: number | null;
  expired?: boolean;
  clockTampered?: boolean;
  lastTrustedTime?: string | null;
  errorCode?: string;
  error?: string;
}

export interface UserDeletionCheckResult {
  allowed: boolean;
  reason: string | null;
  suggestDisable: boolean;
  alreadyDisabled?: boolean;
  counts: { assignments: number; grades: number; activityLogs: number };
}

export interface SettingsNavigationRequest {
  section: 'users';
  editUserId?: string;
  focusField?: 'email';
  nonce: number;
}

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean;
      license: {
        getStatus: () => Promise<LicenseStatus>;
        activate: (serial: string) => Promise<LicenseStatus>;
        onStatusChanged?: (callback: (status: LicenseStatus) => void) => () => void;
      };
      platform: string;
      version: string;
      auth: {
        setupFirstAdmin?: (data: { username: string; email: string; password: string }) => Promise<{ success: boolean; session?: AuthSession; error?: string }>;
        setSession: (session: AuthSession) => Promise<{ success: boolean }>;
        clearSession: () => Promise<{ success: boolean }>;
        requestPasswordResetCode: (username: string) => Promise<{
          success: boolean;
          maskedEmail?: string;
          message?: string;
          error?: string;
        }>;
        verifyResetCodeAndChangePassword: (
          username: string,
          code: string,
          newPassword: string
        ) => Promise<{ success: boolean; message?: string; error?: string }>;
        changePassword?: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
        forceChangePassword?: (newPassword: string, adminEmail?: string) => Promise<{ success: boolean; error?: string }>;
        adminResetUserPassword?: (userId: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
        getCurrentUser: () => Promise<AuthSession['user'] | null>;
        updateOwnTeacherProfile: (updates: { username: string; fullName: string; currentPassword?: string; newPassword?: string }) => Promise<{ success: boolean; user?: { id: string; username: string; fullName: string; role: 'teacher' }; error?: string }>;
        createTeacherAccount?: (data: { username: string; fullName: string; password: string }) => Promise<{ success: boolean; id?: string; error?: string }>;
        setAccessCode?: (code: string, newAdminPassword?: string) => Promise<{ success: boolean; error?: string }>;
        verifyAccessCode?: (code: string) => Promise<any>;
        isAccessCodeConfigured?: () => Promise<{ isConfigured: boolean }>;
      };
      teacher: {
        getWorkspace: () => Promise<TeacherWorkspaceData>;
        getLanStatus: () => Promise<{ enabled: boolean; port: number | null; addresses: { interfaceName: string; kind: 'hotspot' | 'wifi' | 'ethernet' | 'network'; label: string; address: string; url: string }[] }>;
        openHotspotSettings: () => Promise<{ success: boolean; error?: string }>;
        getGradeEntryControl: (academicYearId: string) => Promise<{ activeField: string | null; updatedAt?: string | null }>;
        saveGradeEntryControl: (academicYearId: string, activeField: string | null) => Promise<{ activeField: string | null; updatedAt?: string | null }>;
        getConnectedTeachers?: () => Promise<ConnectedTeachersResponse>;
        setGradeEntryPermission?: (teacherId: string, enabled: boolean) => Promise<{ success: boolean; teacherId: string; gradeEntryEnabled: boolean }>;
      };
      smtp: {
        getSmtpStatus: () => Promise<{
          isConfigured: boolean;
          host: string;
          port: number;
          userEmail: string;
          rawEmail: string;
        }>;
        saveConfig: (config: {
          host?: string;
          port?: number | string;
          secure?: boolean;
          user?: string;
          pass?: string;
        }) => Promise<{ success: boolean; error?: string }>;
        testConnection: (config?: {
          host?: string;
          port?: number | string;
          secure?: boolean;
          user?: string;
          pass?: string;
        }) => Promise<{ success: boolean; message?: string; error?: string }>;
        sendTestEmail?: (toEmail?: string) => Promise<{ success: boolean; message?: string; error?: string }>;
      };
      db: {
        onTeacherGradesUpdated: (callback: (change: { assignmentId: string; studentId: string; field: string; gradeId?: string; grade?: GradeRecord }) => void) => () => void;
        init: () => Promise<{ success: boolean; error?: string }>;
        loadAll: (options?: { slimEmptyJson?: boolean; compact?: boolean; excludeCertificateImage?: boolean }) => Promise<any>;
        getUsers?: () => Promise<UserAccount[]>;
        getReferenceData?: () => Promise<any>;
        getCertificateTemplateImage?: () => Promise<{ hasImage: boolean; imageData: string | null }>;
        getGradeById?: (gradeId: string) => Promise<any | null>;
        getGradesByScope?: (scope: { academicYearId?: string; classId?: string; sectionId?: string; subjectId?: string }) => Promise<any[]>;
        getStudentsByScope?: (scope: { academicYearId?: string; classId?: string; sectionId?: string }) => Promise<any[]>;
        getTeacherAssignments: (teacherId?: string) => Promise<TeacherAssignment[]>;
        saveTeacherAssignments: (teacherId: string, assignments: TeacherAssignment[]) => Promise<any>;
        saveSettings: (key: string, value: any) => Promise<any>;
        upsertUser: (user: UserAccount) => Promise<any>;
        upsertYear: (year: AcademicYear) => Promise<any>;
        executeYearsBatch?: (years: AcademicYear[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; count?: number; error?: string }>;
        upsertClass: (cls: SchoolClass) => Promise<any>;
        upsertSection: (sec: Section) => Promise<any>;
        upsertSubject: (sub: Subject) => Promise<any>;
        upsertStudent: (stu: Student) => Promise<any>;
        executeStudentsBatch: (students: Student[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; count?: number; error?: string }>;
        executeStudentImportBatch?: (
          newStudents: Student[],
          updatedStudents: Array<{
            studentId: string;
            academicYearId?: string;
            fields: Partial<Pick<Student, 'name' | 'registrationNumber' | 'fatherPhone' | 'birthDate'>>;
          }>,
          activityLog?: SystemActivityLog
        ) => Promise<{ success: boolean; addedCount?: number; updatedCount?: number; error?: string }>;
        executeClassWithSectionsBatch: (schoolClass: SchoolClass, sections: Section[], activityLogs?: SystemActivityLog[]) => Promise<{ success: boolean; sectionCount?: number; error?: string }>;
        executeSubjectsBatch: (classId: string, subjects: Subject[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; count?: number; error?: string }>;
        executeStructureCopyBatch: (classes: SchoolClass[], sections: Section[], subjects: Subject[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; classCount?: number; sectionCount?: number; subjectCount?: number; error?: string }>;
        upsertGrade: (grade: GradeRecord) => Promise<any>;
        saveExemptionSettings: (settings: ExemptionSettings) => Promise<any>;
        saveDecisionSettings: (settings: AcademicYearDecisionSettings) => Promise<any>;
        upsertDecisionGrant: (grant: DecisionGrantRecord) => Promise<any>;
        executeDecisionGrantsDeleteBatch?: (ids: string[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; deletedCount?: number; error?: string }>;
        saveCertificateTemplate: (config: CertificateTemplateConfig, imageData?: string) => Promise<any>;
        upsertPromotionLog: (log: StudentPromotionBatchLog) => Promise<any>;
        executeStudentPromotionBatch: (students: Student[], promotionLog?: StudentPromotionBatchLog, activityLog?: SystemActivityLog) => Promise<{ success: boolean; studentCount?: number; error?: string }>;
        executeStudentTransferBatch: (student: Student, updatedGrades?: GradeRecord[], deletedGradeIds?: string[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; gradeCount?: number; deletedGradeCount?: number; error?: string }>;
        executeGradeSaveBatch: (grade: GradeRecord, removedGrantIds?: string[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; removedGrantCount?: number; error?: string }>;
        executeGradesBatch?: (grades: GradeRecord[], removedGrantIds?: string[], activityLog?: SystemActivityLog) => Promise<{ success: boolean; count?: number; removedGrantCount?: number; error?: string }>;
        insertActivityLog: (log: SystemActivityLog) => Promise<any>;
        queryActivityLogs: (params: ActivityLogQueryParams) => Promise<ActivityLogPageResult>;
        checkUserDeletion?: (id: string) => Promise<UserDeletionCheckResult>;
        deleteEntity: (table: string, id: string) => Promise<any>;
        deleteStudentCascade: (studentId: string, activityLog?: SystemActivityLog) => Promise<any>;
        executeStudentsDeleteBatch?: (
          studentIds: string[],
          activityLog?: SystemActivityLog
        ) => Promise<{ success: boolean; deletedCount?: number; error?: string }>;
        deleteClassCascade: (classId: string, activityLog?: SystemActivityLog) => Promise<any>;
        createBackup: () => Promise<any>;
        getBackupsInfo: () => Promise<any>;
        exportSql: () => Promise<string>;
        restoreDb: () => Promise<{ success: boolean; message?: string; error?: string }>;
      };
      dialog: {
        openDirectory: () => Promise<string | null>;
        openFile: (filters: { name: string; extensions: string[] }[]) => Promise<string | null>;
      };
      shell: {
        openExternal: (url: string) => Promise<{ success: boolean; error?: string }>;
      };
      print: {
        getPrinters: () => Promise<PrinterDevice[]>;
        printDocument: (options?: PrintDocumentOptions) => Promise<{ success: boolean; error?: string }>;
        savePdf: (options?: SavePdfOptions) => Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }>;
        saveImages: (options?: SavePdfOptions) => Promise<{ success: boolean; files?: string[]; canceled?: boolean; error?: string }>;
      };
      system?: {
        getInstalledFonts: (forceRefresh?: boolean) => Promise<{
          success: boolean;
          fonts: string[];
          source?: string;
          error?: string;
        }>;
      };
      updater?: {
        getState: () => Promise<UpdaterState | null>;
        checkForUpdates: (options?: { manual?: boolean }) => Promise<{ success: boolean; error?: string; state?: UpdaterState }>;
        downloadUpdate: () => Promise<{ success: boolean; error?: string; cancelled?: boolean; state?: UpdaterState }>;
        deferUpdate: () => Promise<{ success: boolean; state?: UpdaterState }>;
        installUpdate: (options?: { forceBypassUnsavedCheck?: boolean }) => Promise<{ success: boolean; requiresSaveConfirmation?: boolean; error?: string; backupPath?: string }>;
        setChannel: (channel: UpdateChannel, betaFeedUrl?: string) => Promise<UpdaterState | null>;
        setUnsavedEdits: (hasUnsaved: boolean) => Promise<{ hasUnsavedEdits: boolean }>;
        clearRecoveryBanner: () => Promise<{ success: boolean }>;
        getHistory: () => Promise<UpdaterHistoryPayload>;
        rollbackDatabaseBackup: (backupPath: string) => Promise<{ success: boolean; message?: string; error?: string }>;
        onStatusChanged: (callback: (state: UpdaterState) => void) => () => void;
      };
    };
  }
}

export type UpdateStatusCode =
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'awaiting_confirmation'
  | 'downloading'
  | 'downloaded'
  | 'ready_to_install'
  | 'connection_error'
  | 'download_error'
  | 'integrity_error';

export type UpdatePolicy = 'normal' | 'security' | 'critical';
export type UpdateChannel = 'stable' | 'beta';

export interface UpdateRecoveryStatus {
  needed: boolean;
  recovered: boolean;
  reason: string;
  restoredFromBackup: string | null;
  restoreError?: string | null;
  previousVersion: string;
  failedVersion: string;
  manualRollbackSteps: string[];
  timestamp: string;
}

export interface UpdaterState {
  currentVersion: string;
  channel: UpdateChannel;
  betaFeedUrl: string;
  repositoryUrl: string;
  status: UpdateStatusCode;
  statusLabelAr: string;
  updateAvailable: boolean;
  latestVersion: string | null;
  releaseDate: string | null;
  releaseSizeBytes: number | null;
  releaseNotes: string;
  policy: UpdatePolicy;
  policyLabelAr: string;
  mandatory: boolean;
  graceDays: number;
  graceDeadline: string | null;
  graceExpired: boolean;
  remainingGraceDays: number | null;
  remainingGraceHours: number | null;
  downloadProgress: number;
  bytesTransferred: number;
  bytesTotal: number;
  bytesPerSecond: number;
  lastCheckedAt: string | null;
  sessionDismissed: boolean;
  errorMessage: string | null;
  isOfflineFallback: boolean;
  recoveryStatus: UpdateRecoveryStatus | null;
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  sha512Verified: boolean;
}

export interface UpdateHistoryRecord {
  id: string;
  fromVersion: string;
  toVersion: string;
  channel: UpdateChannel;
  policy: UpdatePolicy;
  status: string;
  schemaVersionFrom: number | null;
  schemaVersionTo: number | null;
  backupPath: string | null;
  installerSha512: string | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface PreUpdateBackupRecord {
  fileName: string;
  backupPath: string;
  metaPath: string | null;
  createdAt: string;
  fromVersion: string;
  toVersion: string;
  schemaVersion: number;
  fileSize: number;
  sha256: string | null;
  verified: boolean;
}

export interface UpdaterHistoryPayload {
  history: UpdateHistoryRecord[];
  backups: PreUpdateBackupRecord[];
  schemaVersion: number;
  migrations: { version: number; name: string; appliedAt: string; checksum: string; appVersion?: string }[];
  dbLocation: { safe: boolean; dbPath: string; userDataDir: string; reason?: string } | null;
}

export interface PrinterDevice {
  name: string;
  displayName: string;
  description: string;
  isDefault: boolean;
  status: number;
}

export type PaperSize = 'A5' | 'A4' | 'Letter' | 'A3';

export interface PrintDocumentOptions {
  html?: string;
  assets?: Record<string, string>;
  silent?: boolean;
  deviceName?: string;
  landscape?: boolean;
  printBackground?: boolean;
  pageSize?: PaperSize;
  copies?: number;
  margins?: {
    marginType?: 'default' | 'none' | 'printableArea' | 'custom';
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  };
}

export interface SavePdfOptions {
  html?: string;
  assets?: Record<string, string>;
  title?: string;
  landscape?: boolean;
  printBackground?: boolean;
  pageSize?: PaperSize;
  margins?: {
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  };
}




