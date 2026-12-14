import assert from 'node:assert/strict';
import {
  DEFAULT_STUDENT_PAGE_SIZE,
  areAllStudentIdsSelected,
  getStudentPageCount,
  getStudentPaginationRange,
  paginateStudents,
  toggleFilteredStudentSelection,
} from '../utils/studentPagination';

console.log('--- Student table pagination tests ---');
assert.equal(DEFAULT_STUDENT_PAGE_SIZE, 25);

const students = Array.from({ length: 119 }, (_, index) => ({ id: `student-${index + 1}` }));
assert.equal(getStudentPageCount(students.length, 25), 5);
assert.equal(paginateStudents(students, 1, 25).length, 25);
assert.equal(paginateStudents(students, 2, 25)[0].id, 'student-26');
assert.equal(paginateStudents(students, 5, 25).length, 19);
assert.equal(paginateStudents(students, 6, 25).length, 0);
assert.equal(getStudentPageCount(0, 25), 1);
assert.deepEqual(getStudentPaginationRange(119, 3, 25), { from: 51, to: 75, total: 119 });
assert.deepEqual(getStudentPaginationRange(0, 1, 25), { from: 0, to: 0, total: 0 });
assert.equal(getStudentPageCount(119, 50), 3);

const selected = ['outside-filter', 'student-1'];
const filtered = ['student-1', 'student-2'];
assert.equal(areAllStudentIdsSelected(filtered, selected), false);
assert.deepEqual(toggleFilteredStudentSelection(selected, filtered), ['outside-filter', 'student-1', 'student-2']);
assert.deepEqual(toggleFilteredStudentSelection(['outside-filter', ...filtered], filtered), ['outside-filter']);
console.log('All student table pagination tests passed.');
