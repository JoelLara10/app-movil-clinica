const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
function load(file, dependencies) {
 const module = { exports: {} };
 const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/services', file), 'utf8'), { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code;
 vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert.ok(dependencies[name], name); return dependencies[name]; } });
 return module.exports;
}
const files = load('fileService.js', {
 'react-native': { Platform: { OS: 'android' } }, 'expo-file-system/legacy': {}, 'expo-sharing': {}, './api': {}, './secureStorage': {},
});
function image(api) { return load('studyImage.js', { './api': { __esModule: true, default: api }, './fileService': files }).loadStudyImage; }
test('image preview uses the authenticated API client and passes local bytes to Android', async () => {
 let called;
 const source = await image({ get: async (...args) => { called = args; return { headers: { 'content-type': 'image/jpeg' }, data: new Uint8Array([255, 216, 255]) }; } })(5239, 'QA con espacio.jpg');
 assert.equal(called[0], '/exams/5239/results/file?filename=QA%20con%20espacio.jpg');
 assert.equal(called[1].responseType, 'arraybuffer');
 assert.equal(source.uri, 'data:image/jpeg;base64,/9j/');
 assert.doesNotMatch(source.uri, /Bearer|https:/);
});
test('invalid context, empty bodies and non-image responses never become previews', async () => {
 let calls = 0;
 const get = async () => { calls++; return { headers: { 'content-type': 'application/json' }, data: new Uint8Array([1]) }; };
 await assert.rejects(image({ get })('../other', 'qa.jpg'));
 assert.equal(calls, 0);
 await assert.rejects(image({ get })(5239, 'qa.jpg'));
 await assert.rejects(image({ get: async () => ({ headers: { 'content-type': 'image/png' }, data: new Uint8Array([]) }) })(5239, 'qa.png'));
});
test('connection failures can be retried without reusing a failed native image URL', async () => {
 let calls = 0;
 const get = async () => { if (++calls === 1) throw new Error('Network Error'); return { headers: { 'content-type': 'image/png' }, data: new Uint8Array([137,80,78,71]) }; };
 const read = image({ get });
 await assert.rejects(read(5239, 'qa.png'));
 assert.match((await read(5239, 'qa.png')).uri, /^data:image\/png;base64,/);
 assert.equal(calls, 2);
});
