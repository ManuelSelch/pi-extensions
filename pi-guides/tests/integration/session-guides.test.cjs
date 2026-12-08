const {test}=require('node:test');
const {createGuidesDriver}=require('./support/guides-driver.cjs');

test('project selector saves project guides settings',async t=>{
 const app=await createGuidesDriver(t);
 await app.choose(['mock','Save'],'project');
 await app.thenProjectConfig({steps:{mock:{enabled:false}}});
});

test('session toggle disables a guide without changing project settings',async t=>{
 const app=await createGuidesDriver(t);
 await app.run();
 app.shouldDelegateGuideState();
 await app.toggleSessionStep('mock');
 await app.run();
 app.shouldKeepSystemContribution();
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

test('status and preview reflect session state without changing the system contribution',async t=>{
 const app=await createGuidesDriver(t);
 await app.run();
 await app.toggleSessionStep('mock');
 await app.status();
 app.thenNotificationContains('mock: off');
 await app.preview();
 app.shouldPreviewExclude('<guide id="mock">');
 await app.run();
 app.shouldKeepSystemContribution();
 await app.restoreSession();
 await app.thenSessionStepEnabled('mock',true);
 app.shouldReleaseSessionOverride('mock',true);
 await app.shouldHaveNoSessionOverrides();
 await app.preview();
 app.shouldPreviewContain('<guide id="mock">');
});

test('enabling an initially disabled guide supplies owned instructions without changing the system contribution',async t=>{
 const app=await createGuidesDriver(t);
 await app.setProject({steps:{mock:{enabled:false}}});
 await app.run();
 app.shouldDelegateGuideState();
 await app.toggleSessionStep('mock');
 await app.thenGuidesTransitionMessage('mock',true);
 await app.run();
 app.shouldKeepSystemContribution();
});

test('Restore releases session ownership so later persistent configuration controls the guide',async t=>{
 const app=await createGuidesDriver(t);
 await app.toggleSessionStep('mock');
 await app.restoreSession();
 app.shouldReleaseSessionOverride('mock',true);
 await app.setProject({steps:{mock:{enabled:false}}});
 await app.run();
 app.thenPromptExcludes('<guide id="mock">');
 await app.thenSessionStepEnabled('mock',false);
 await app.status();
 app.thenNotificationContains('mock: off');
});

test('Restore waits for a queued streaming disable before reading session state',async t=>{
 const app=await createGuidesDriver(t);
 await app.restoreWhileDisablePending('mock');
 app.shouldReleaseSessionOverride('mock',true);
 await app.shouldHaveNoSessionOverrides();
 await app.thenSessionStepEnabled('mock',true);
});

test('session state follows the selected branch and ignores abandoned toggles',async t=>{
 const app=await createGuidesDriver(t);
 const original=app.saveBranch();
 await app.toggleSessionStep('mock');
 const disabled=app.saveBranch();
 app.selectBranch(original);
 await app.thenSessionStepEnabled('mock',true);
 app.selectBranch(disabled);
 await app.thenSessionStepEnabled('mock',false);
});

test('all-off sessions still delegate later activation without changing the system contribution',async t=>{
 const app=await createGuidesDriver(t);
 await app.disableAllProjectGuides();
 await app.run();
 app.shouldHaveNoGuideBlocks();
 app.shouldDelegateGuideState();
 await app.toggleSessionStep('mock');
 await app.thenGuidesTransitionMessage('mock',true);
 await app.run();
 app.shouldKeepSystemContribution();
});

test('removed guide definitions do not reappear from historical session state',async t=>{
 const app=await createGuidesDriver(t);
 await app.toggleSessionStep('mock');
 await app.removeGlobalConfig();
 await app.status();
 app.shouldPreviewExclude('mock:');
 await app.choose(['Save'],'session');
 app.thenNotificationEquals('No guides changes.');
});

test('guides changes preserve the existing model request prefix',async t=>{
 const app=await createGuidesDriver(t);
 await app.run();
 await app.toggleSessionStep('mock');
 await app.run();
 await app.thenCachedPrefixPreserved();
});
