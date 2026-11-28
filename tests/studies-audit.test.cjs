const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
function evaluate(file, deps) {
 const module = { exports: {} };
 const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), { babelrc: false, configFile: false, plugins: [['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }], '@babel/plugin-transform-modules-commonjs'] }).code;
 vm.runInNewContext(code, { module, exports: module.exports, console: { error() {} }, FormData: class { append() {} }, require(name) { assert.ok(deps[name], name); return deps[name]; } });
 return module.exports;
}
const feedback = evaluate('services/adminFeedback.js', {});
function form(name, files, api, id = 990) {
 const alerts = [], states = [], sending = { current: false };
 const hooks = { useEffect() {}, useRef: current => ({ current }), useState(initial) {
   let value = initial === true ? false : initial;
   if (Array.isArray(initial)) value = files;
   if (initial && !Array.isArray(initial) && typeof initial === 'object' && Object.hasOwn(initial, 'paciente')) value = { paciente: 'QA', archivos: [], observaciones: 'BORRADOR QA' };
   states.push(value); return [value, () => {}];
 } };
 const jsx = (type, props) => ({ type, props });
 const native = Object.fromEntries(['View', 'Text', 'ScrollView', 'TouchableOpacity', 'TextInput', 'ActivityIndicator', 'Switch'].map(key => [key, key]));
 native.StyleSheet = { create: value => value }; native.Alert = { alert: (...args) => alerts.push(args) };
 const component = evaluate(`components/${name}.js`, {
   react: { __esModule: true, default: hooks, ...hooks }, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native,
   'expo-linear-gradient': { LinearGradient: 'Gradient' }, '@expo/vector-icons': { Ionicons: 'Icon' }, 'expo-document-picker': {},
   '../services/api': { __esModule: true, default: api }, '../services/adminFeedback': feedback,
   '../services/EstudiosCache': { invalidateCachePrefix: async () => {}, removeCache: async () => {}, CacheKeys: { counts: 'counts', examenInfo: () => 'info', examenEditInfo: () => 'edit' } },
   '../hooks/useMedicalRequests': { __esModule: true, default: () => ({ connection: { status: 'remote' }, sending, current: () => true, load: async () => {} }) },
   './NursingConnectionStatus': { __esModule: true, default: 'ConnectionCard' },
   '../context/LanguageContext': { useLanguage: () => ({ t: key => key }) },
 }).default;
 let tree = component({ route: { params: { id_examen: id, tipo: 'LABORATORIO' } }, navigation: { goBack() {} } });
 tree = tree.type(tree.props);
 const nodes = []; function visit(node) { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) return node.forEach(visit); nodes.push(node); visit(node.props?.children); } visit(tree);
 const submit = nodes.find(node => node.props?.onPress?.name === 'handleSubmit')?.props.onPress;
 assert.ok(submit); return { submit, alerts, states, nodes };
}
for (const name of ['UploadResultForm', 'EditResultForm']) {
 test(`${name}: empty, invalid format and invalid request never send`, async () => {
   let calls = 0; const api = { post: async () => calls++, put: async () => calls++ };
   await form(name, [], api).submit();
   await form(name, [{ name: 'qa.exe', size: 10, uri: 'file://qa' }], api).submit();
   await form(name, [{ name: 'qa.pdf', size: 10, uri: 'file://qa' }], api, '../other').submit();
   assert.equal(calls, 0);
 });
 test(`${name}: failed save retains files, blocks double press and sanitizes error`, async () => {
   let calls = 0, reject;
   const send = () => { calls++; return new Promise((_resolve, fail) => { reject = fail; }); };
   const files = [{ name: 'qa.pdf', size: 20, uri: 'file://qa' }];
   const screen = form(name, files, { post: send, put: send });
   const pending = screen.submit(); await screen.submit(); assert.equal(calls, 1);
   reject(new Error('private mongodb password token')); await pending;
   assert.ok(screen.states.includes(files));
   assert.doesNotMatch(JSON.stringify(screen.alerts), /private mongodb|password token/);
   assert.ok(screen.nodes.some(node => node.type === 'ConnectionCard'));
 });
}
