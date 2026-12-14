/**
 * Admin role rules. The marketing module is restricted to ADMIN and
 * SUPER_ADMIN; ANALYST accounts cannot open it or see its navigation.
 * The backend enforces the same rule, so this only keeps the UI honest.
 */

export const MARKETING_ROLES = ['ADMIN', 'SUPER_ADMIN'] as const;

export function normalizeRole(role: string | null | undefined): string {
  return typeof role === 'string' ? role.trim().toUpperCase() : '';
}

export function canAccessMarketing(role: string | null | undefined): boolean {
  return (MARKETING_ROLES as readonly string[]).includes(normalizeRole(role));
}
