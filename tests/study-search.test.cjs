const { test } = require('node:test');
const assert = require('node:assert/strict');
const { filterStudies } = require('../src/utils/studySearch');
const rows = Array.from({ length: 150 }, (_, index) => ({ id_examen: index + 1, paciente: index === 149 ? 'QA ADMIN 20261126 PRUEBA SINTETICA' : 'OTRO QA', estudios: 'Biometría Hemática' }));
test('search finds a request beyond the old 100-record limit, ignoring case and accents', () => {
  assert.equal(filterStudies(rows, '  qa admin 20261126 ').length, 1);
  assert.equal(filterStudies(rows, 'biometria hematica').length, 150);
  assert.equal(filterStudies(rows, '150')[0].id_examen, 150);
});
test('empty and missing queries do not alter source records', () => {
  assert.equal(filterStudies(rows, '').length, 150);
  assert.equal(filterStudies(rows, 'NO EXISTE').length, 0);
  assert.equal(rows.length, 150);
});
