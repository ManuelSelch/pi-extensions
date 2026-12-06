const {test}=require('node:test');
const {createGuidesDriver}=require('./support/guides-driver.cjs');

test('project selector saves project guides settings',async t=>{
 const app=await createGuidesDriver(t);
 await app.choose(['mock','Save'],'project');
 await app.thenProjectConfig({steps:{mock:{enabled:false}}});
});

test('session toggle disables a guide without changing project settings',async t=>{
 const app=await createGuidesDriver(t);
 await app.toggleSessionStep('mock');
 await app.thenSessionStepEnabled('mock',false);
 await app.thenGuidesTransitionMessage('mock',false);
 await app.thenNoProjectConfig();
});

test('session toggle enables a guide with its instructions',async t=>{
 const app=await createGuidesDriver(t);
 await app.setProject({steps:{mock:{enabled:false}}});
 await app.toggleSessionStep('mock');
 await app.thenSessionStepEnabled('mock',true);
 await app.thenGuidesTransitionMessage('mock',true);
 await app.thenProjectConfig({steps:{mock:{enabled:false}}});
});

test('session overrides do not leak into a new session',async t=>{
 const app=await createGuidesDriver(t);
 await app.toggleSessionStep('mock');
 await app.startNewSession();
 await app.thenSessionStepEnabled('mock',true);
});

test('guides changes preserve the existing model request prefix',async t=>{
 const app=await createGuidesDriver(t);
 await app.run();
 await app.toggleSessionStep('mock');
 await app.run();
 await app.thenCachedPrefixPreserved();
});
