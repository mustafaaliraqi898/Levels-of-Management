export const DEFAULT_STUDENT_PAGE_SIZE = 25;

export function getStudentPageCount(totalItems: number, pageSize: number): number {
  const safeTotal = Number.isFinite(totalItems) ? Math.max(0, Math.floor(totalItems)) : 0;
  const safePageSize = Number.isFinite(pageSize) ? Math.floor(pageSize) : 0;
  if (safePageSize <= 0) return 1;
  return Math.max(1, Math.ceil(safeTotal / safePageSize));
}

export function clampStudentPage(page: number, totalPages: number): number {
  const safeTotalPages = Number.isFinite(totalPages) ? Math.max(1, Math.floor(totalPages)) : 1;
  const safePage = Number.isFinite(page) ? Math.floor(page) : 1;
  return Math.min(Math.max(1, safePage), safeTotalPages);
}

export function paginateStudents<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const safePageSize = Number.isFinite(pageSize) ? Math.floor(pageSize) : 0;
  if (safePageSize <= 0) return [];
  const safePage = clampStudentPage(page, getStudentPageCount(items.length, safePageSize));
  const start = (safePage - 1) * safePageSize;
  return items.slice(start, start + safePageSize);
}

export function getStudentPaginationRange(totalItems: number, page: number, pageSize: number) {
  const safeTotal = Number.isFinite(totalItems) ? Math.max(0, Math.floor(totalItems)) : 0;
  const safePageSize = Number.isFinite(pageSize) ? Math.floor(pageSize) : 0;
  if (safeTotal <= 0 || safePageSize <= 0) return { from: 0, to: 0, total: 0 };
  const safePage = clampStudentPage(page, getStudentPageCount(safeTotal, safePageSize));
  return {
    from: (safePage - 1) * safePageSize + 1,
    to: Math.min(safePage * safePageSize, safeTotal),
    total: safeTotal,
  };
}

export function areAllStudentIdsSelected(filteredIds: readonly string[], selectedIds: readonly string[]): boolean {
  if (filteredIds.length === 0) return false;
  const selected = new Set(selectedIds);
  return filteredIds.every((id) => selected.has(id));
}

export function toggleFilteredStudentSelection(
  selectedIds: readonly string[],
  filteredIds: readonly string[]
): string[] {
  if (areAllStudentIdsSelected(filteredIds, selectedIds)) {
    const filtered = new Set(filteredIds);
    return selectedIds.filter((id) => !filtered.has(id));
  }
  return [...new Set([...selectedIds, ...filteredIds])];
}
