import assert from 'node:assert/strict';
import {
  DEFAULT_STUDENT_PAGE_SIZE,
  areAllStudentIdsSelected,
  clampStudentPage,
  getStudentPageCount,
  getStudentPaginationRange,
  paginateStudents,
  toggleFilteredStudentSelection,
} from '../utils/studentPagination';

console.log('--- Student table pagination tests ---');

// 1. Default page size and a large class spanning multiple pages.
assert.equal(DEFAULT_STUDENT_PAGE_SIZE, 25);
const students = Array.from({ length: 119 }, (_, index) => ({ id: `student-${index + 1}` }));
assert.equal(getStudentPageCount(students.length, 25), 5);

// 2. First page and continuous page boundaries.
assert.equal(paginateStudents(students, 1, 25).length, 25);
assert.equal(paginateStudents(students, 2, 25)[0].id, 'student-26');
assert.equal(paginateStudents(students, 2, 25)[24].id, 'student-50');

// 3. Last partial page must contain only the remaining students.
assert.equal(paginateStudents(students, 5, 25).length, 19);
assert.equal(paginateStudents(students, 5, 25)[18].id, 'student-119');

// 4. Empty results still have one logical page and an empty range.
assert.equal(getStudentPageCount(0, 25), 1);
assert.deepEqual(getStudentPaginationRange(0, 1, 25), { from: 0, to: 0, total: 0 });
assert.deepEqual(paginateStudents([], 1, 25), []);

// 5. Changing page size recalculates page count and range.
assert.equal(getStudentPageCount(119, 50), 3);
assert.deepEqual(getStudentPaginationRange(119, 2, 50), { from: 51, to: 100, total: 119 });
assert.equal(paginateStudents(students, 3, 100).length, 19);

// 6. When deletions or filters shrink the result set, the current page is clamped.
assert.equal(clampStudentPage(5, getStudentPageCount(74, 25)), 3);
assert.equal(clampStudentPage(2, getStudentPageCount(0, 25)), 1);
assert.equal(clampStudentPage(0, 4), 1);
assert.equal(clampStudentPage(Number.NaN, 4), 1);

// 7. Out-of-range and invalid page inputs are handled safely.
assert.deepEqual(paginateStudents(students, 99, 25), students.slice(100));
assert.deepEqual(paginateStudents(students, 2, 0), []);
assert.equal(getStudentPageCount(Number.NaN, 25), 1);
assert.equal(getStudentPageCount(100, Number.NaN), 1);

// 8. Selection state survives page changes because selection is ID-based.
const pageOneIds = students.slice(0, 25).map((student) => student.id);
const pageTwoIds = students.slice(25, 50).map((student) => student.id);
const afterPageOne = toggleFilteredStudentSelection([], pageOneIds);
const afterPageTwo = toggleFilteredStudentSelection(afterPageOne, pageTwoIds);
assert.equal(afterPageTwo.length, 50);
assert.equal(areAllStudentIdsSelected([...pageOneIds, ...pageTwoIds], afterPageTwo), true);

// 9. Select-all is based on all filtered results, not only the visible page.
const filteredIds = ['student-1', 'student-2', 'student-3'];
assert.equal(areAllStudentIdsSelected(filteredIds, ['student-1', 'student-2']), false);
assert.equal(areAllStudentIdsSelected(filteredIds, ['student-1', 'student-2', 'student-3']), true);

// 10. Toggling filtered selection preserves IDs outside the active filter.
const selected = ['outside-filter', 'student-1'];
assert.deepEqual(
  toggleFilteredStudentSelection(selected, ['student-1', 'student-2']),
  ['outside-filter', 'student-1', 'student-2']
);
assert.deepEqual(
  toggleFilteredStudentSelection(['outside-filter', 'student-1', 'student-2'], ['student-1', 'student-2']),
  ['outside-filter']
);
assert.equal(areAllStudentIdsSelected([], ['outside-filter']), false);

console.log('All 10 student table pagination scenarios passed.');
