export const DEFAULT_STUDENT_PAGE_SIZE = 25;

export function getStudentPageCount(totalItems: number, pageSize: number): number {
  if (!Number.isFinite(pageSize) || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(Math.max(0, totalItems) / pageSize));
}

export function paginateStudents<T>(items: readonly T[], page: number, pageSize: number): T[] {
  if (!Number.isFinite(pageSize) || pageSize <= 0) return [];
  const safePage = Math.max(1, Math.floor(page));
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function getStudentPaginationRange(totalItems: number, page: number, pageSize: number) {
  if (totalItems <= 0 || pageSize <= 0) return { from: 0, to: 0, total: 0 };
  const pageCount = getStudentPageCount(totalItems, pageSize);
  const safePage = Math.min(Math.max(1, Math.floor(page)), pageCount);
  return {
    from: (safePage - 1) * pageSize + 1,
    to: Math.min(safePage * pageSize, totalItems),
    total: totalItems,
  };
}

export function areAllStudentIdsSelected(filteredIds: readonly string[], selectedIds: readonly string[]): boolean {
  return filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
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
