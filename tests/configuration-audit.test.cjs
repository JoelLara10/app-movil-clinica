const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const babel=require('@babel/core');
function hook(){
 let clears=0, failure=null;const messages=[];
 const requests={sending:{current:false},current:()=>true,fail:(message,denied)=>{failure={message,denied};}};
 const dependencies={
 './useMedicalRequests':{__esModule:true,default:()=>requests},
 '../services/cacheService':{__esModule:true,default:{clear:()=>{clears++;}}},
 '../services/adminFeedback':{adminErrorMessage:()=> 'Error seguro'},
 };
 const file=path.join(__dirname,'../src/hooks/useConfigurationRequests.js');
 const code=babel.transformSync(fs.readFileSync(file,'utf8'),{babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs']}).code;
 const module={exports:{}};vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert.ok(dependencies[name],name);return dependencies[name];}});
 return {requests:module.exports.default('config-test'),messages,deactivate:()=>{requests.current=()=>false;},get clears(){return clears;},get failure(){return failure;}};
}
test('Configuración móvil evita escrituras duplicadas y libera el bloqueo al fallar',async()=>{
 const h=hook();let reject,calls=0;
 const action=()=>{calls++;return new Promise((_,fail)=>{reject=fail;});};
 const first=h.requests.run(action);await h.requests.run(action);assert.equal(calls,1);
 reject(new Error('secret database connection'));await first;
 assert.equal(h.requests.sending.current,false);assert.equal(h.failure.message,'Error seguro');
 await h.requests.run(async()=>{calls++;});assert.equal(calls,2);
});
test('Configuración móvil limpia el caché y oculta datos tras una respuesta 403',()=>{
 const h=hook();h.requests.report({response:{status:403}},message=>h.messages.push(message));
 assert.equal(h.clears,1);assert.equal(h.failure.denied,true);assert.equal(h.messages.length,0);
});
test('Configuración móvil ignora errores de una pantalla desmontada',()=>{
 const h=hook();h.deactivate();
 h.requests.report({response:{status:403}},message=>h.messages.push(message));
 assert.equal(h.clears,0);assert.equal(h.failure,null);assert.equal(h.messages.length,0);
});
