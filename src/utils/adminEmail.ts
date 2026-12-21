export const ADMIN_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAdminEmail(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function isValidAdminEmail(value?: string | null): boolean {
  const normalized = normalizeAdminEmail(value);
  return Boolean(normalized) && normalized.length <= 254 && ADMIN_EMAIL_REGEX.test(normalized);
}

export function validateAdminEmail(value?: string | null): {
  valid: boolean;
  email: string;
  error?: string;
} {
  const email = normalizeAdminEmail(value);
  if (!email) {
    return {
      valid: false,
      email: '',
      error: 'البريد الإلكتروني لحساب المدير إلزامي ولا يمكن تركه فارغاً.',
    };
  }
  if (email.length > 254 || !ADMIN_EMAIL_REGEX.test(email)) {
    return {
      valid: false,
      email,
      error: 'يرجى إدخال عنوان بريد إلكتروني صحيح (مثال: admin@school.edu.iq).',
    };
  }
  return { valid: true, email };
}

export function shouldPromptMissingAdminEmail(user?: {
  role?: string;
  email?: string | null;
  mustChangePassword?: boolean;
} | null): boolean {
  if (!user || user.role !== 'admin') return false;
  if (user.mustChangePassword) return false;
  return !isValidAdminEmail(user.email);
}
