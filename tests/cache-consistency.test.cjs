const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
function evaluate(file, deps = {}) {
 const module = { exports: {} };
 const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code;
 vm.runInNewContext(code, { module, exports: module.exports, require(name) { assert.ok(deps[name], name); return deps[name]; } });
 return module.exports;
}
function resource(api) {
 const cache = evaluate('services/cacheService.js').default;
 const states = [], refs = [], effects = [];
 let stateIndex, refIndex, effectIndex, pending;
 const react = {
  useState(initial) { const i = stateIndex++; if (states.length <= i) states[i] = initial; return [states[i], value => { states[i] = value; }]; },
  useRef(current) { return refs[refIndex++] ||= { current }; },
  useEffect(callback, deps) { const i = effectIndex++; if (!effects[i] || deps.some((value, index) => value !== effects[i].deps[index])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
 };
 const hook = evaluate('hooks/useMedicalRequests.js', {
  react, '../services/api': { __esModule: true, default: api }, '../services/cacheService': { __esModule: true, default: cache },
  '../services/adminFeedback': { adminErrorMessage: () => 'Error de conexión seguro' },
 }).default;
 function render(context) { stateIndex = refIndex = effectIndex = 0; pending = []; const result = hook(context); pending.forEach(run => run()); return result; }
 return { render, cache, state: () => states[0] };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
test('cached history is shown before the pending network reply and then revalidated', async () => {
 let resolve;
 const screen = resource({ get: () => new Promise(done => { resolve = done; }) });
 const old = [{ id_nota: 1 }], fresh = [{ id_nota: 2 }], visible = [];
 await screen.cache.set('medical_qa_/appointments/1/nursing-notes', old, 120000);
 const request = screen.render('patient:1').load('/appointments/1/nursing-notes', data => visible.push(data));
 await flush();
 assert.equal(visible[0], old); assert.equal(screen.state().status, 'refreshing');
 resolve({ data: fresh }); await request;
 assert.equal(visible.at(-1), fresh); assert.equal(screen.state().status, 'remote');
});
test('offline refresh preserves a temporary copy and recovers with new server data', async () => {
 let connected = false;
 const screen = resource({ get: async () => { if (!connected) throw new Error('Network Error'); return { data: [{ id: 2 }] }; } });
 await screen.cache.set('medical_qa_/appointments/1/nursing-care', [{ id: 1 }]);
 const hook = screen.render('patient:1'); let visible;
 await hook.load('/appointments/1/nursing-care', data => { visible = data; });
 assert.equal(visible[0].id, 1); assert.equal(screen.state().status, 'cache');
 connected = true; await hook.load('/appointments/1/nursing-care', data => { visible = data; });
 assert.equal(visible[0].id, 2); assert.equal(screen.state().status, 'remote');
});
test('permission denial clears the visible list and its cached response', async () => {
 const screen = resource({ get: async () => { throw { response: { status: 403 } }; } });
 await screen.cache.set('medical_qa_/appointments/1/nursing-notes', [{ id: 1 }]);
 let visible; await screen.render('patient:1').load('/appointments/1/nursing-notes', data => { visible = data; });
 assert.equal(visible.length, 0); assert.equal(screen.state().denied, true);
 assert.equal(await screen.cache.get('medical_qa_/appointments/1/nursing-notes'), null);
});
test('a response for the previous patient is neither applied nor cached', async () => {
 const resolvers = {};
 const screen = resource({ get: url => new Promise(done => { resolvers[url] = done; }) });
 let previousApplied = false, latest;
 const first = screen.render('patient:1').load('/appointments/1/nursing-care', () => { previousApplied = true; }); await flush();
 const second = screen.render('patient:2').load('/appointments/2/nursing-care', data => { latest = data; }); await flush();
 resolvers['/appointments/1/nursing-care']({ data: [{ id: 1 }] }); await first;
 resolvers['/appointments/2/nursing-care']({ data: [{ id: 2 }] }); await second;
 assert.equal(previousApplied, false); assert.equal(latest[0].id, 2);
 assert.equal(await screen.cache.get('medical_qa_/appointments/1/nursing-care'), null);
});
test('expired entries do not replace a new patient load with stale data', async () => {
 let resolve; const screen = resource({ get: () => new Promise(done => { resolve = done; }) });
 await screen.cache.set('medical_qa_/appointments/1/nursing-care', [{ id: 1 }], -1);
 let calls = 0; const pending = screen.render('patient:1').load('/appointments/1/nursing-care', () => { calls++; });
 await flush(); assert.equal(calls, 0); resolve({ data: [] }); await pending; assert.equal(calls, 1);
});
function client() {
 let token = 'QA-SESSION-A', request, success, failure, expired = 0;
 const cleared = [], retries = [];
 const api = { defaults: { headers: {} }, interceptors: { request: { use(fn) { request = fn; } }, response: { use(ok, fail) { success = ok; failure = fail; } } }, request: async config => { retries.push(config); return { data: { revision: 2 } }; } };
 evaluate('services/api.js', {
  axios: { __esModule: true, default: { create: () => api } }, 'expo-constants': { __esModule: true, default: { expoConfig: { extra: { API_URL: 'https://qa.invalid/api/v1' } } } },
  './secureStorage': { getToken: async () => token, clearStoredSession: async () => { token = null; } },
  './cacheService': { __esModule: true, default: { clear: async () => cleared.push('clinical') } },
  './adminCache': { clearAdminCache: async () => cleared.push('admin') }, './EstudiosCache': { clearEstudiosCache: async () => cleared.push('studies') },
  './sessionEvents': { notifySessionExpired: () => { expired++; } },
 });
 return { request: config => request({ headers: {}, ...config }), success: value => success(value), failure: value => failure(value), setToken: value => { token = value; }, cleared, retries, expired: () => expired };
}
test('a successful write invalidates all module caches and retries an older in-flight GET', async () => {
 const api = client(), read = await api.request({ method: 'get' }), write = await api.request({ method: 'post' });
 await api.success({ config: write, data: {} }); assert.deepEqual(api.cleared.sort(), ['admin', 'clinical', 'studies']);
 const result = await api.success({ config: read, data: { revision: 1 } });
 assert.equal(result.data.revision, 2); assert.equal(api.retries.length, 1); assert.equal(api.retries[0].cacheRetried, true);
});
test('an old session cannot return data or expire the newly logged-in user', async () => {
 const api = client(), config = await api.request({ method: 'get' }); api.setToken('QA-SESSION-B');
 await assert.rejects(api.success({ config, data: [{ private: true }] }), error => error.code === 'ERR_SESSION_CHANGED');
 await assert.rejects(api.failure({ config, response: { status: 401 } }), error => error.code === 'ERR_SESSION_CHANGED');
 assert.equal(api.expired(), 0); assert.equal(api.cleared.length, 0);
});
test('expiry of the current session clears all module caches and notifies authentication', async () => {
 const api = client(), config = await api.request({ method: 'get' });
 await assert.rejects(api.failure({ config, response: { status: 401 } }));
 assert.equal(api.expired(), 1); assert.equal(api.cleared.length, 3);
});
