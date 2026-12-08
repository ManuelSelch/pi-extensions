const {test}=require('node:test');
const {createGuidesDriver}=require('./support/guides-driver.cjs');
test('configured guide order and independent prompt contributions are preserved',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('custom-review','CUSTOM REVIEW instructions');
 await app.choose(['custom-review','Save']);
 await app.run();
 app.thenGuidesOrder(['mock','scenario','commit','preview','custom-review']);
 app.thenPromptContains('preview instructions');
 app.thenPromptContains('CUSTOM REVIEW instructions');
 app.thenPromptExcludes('## plan');
 app.thenPromptExcludes('## design');
});
test('an unconfigured installation has no built-in guides or resource dependencies',async t=>{
 const app=await createGuidesDriver(t);
 await app.removeGlobalConfig();
 await app.run();
 app.shouldHaveNoGuideBlocks();
 app.shouldDelegateGuideState();
 await app.discover();
 app.thenDiscoveredCount(0);
 await app.choose(['Save']);
 app.thenNotificationEquals('No guides changes.');
 await app.thenNoProjectConfig();
});

test('a configured custom guide can be enabled without changing extension code',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('custom-review','CUSTOM REVIEW instructions');
 await app.choose(['custom-review','Save']);
 await app.run();app.thenPromptContains('CUSTOM REVIEW instructions');
});
test('custom steps retain global and project override behavior',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('custom-review','CUSTOM REVIEW instructions');
 await app.choose(['custom-review','Save'],'global');
 await app.choose(['custom-review','Save'],'project');
 await app.run();app.thenPromptExcludes('CUSTOM REVIEW instructions');
 await app.choose(['Restore','Save'],'project');
 await app.run();app.thenPromptContains('CUSTOM REVIEW instructions');
});
test('Agentation watch guide is opt-in and injects setup and watch guidance when enabled',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('agentation-watch','AGENTATION WATCH instructions');
 await app.run();app.thenPromptExcludes('AGENTATION WATCH instructions');
 await app.choose(['agentation-watch','Save']);
 await app.run();app.thenPromptContains('AGENTATION WATCH instructions');
});
test('Agentation watch guide can be disabled without changing other guidance',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('agentation-watch','AGENTATION WATCH instructions');
 await app.choose(['agentation-watch','Save']);
 await app.choose(['agentation-watch','Save']);
 await app.run();app.thenPromptExcludes('AGENTATION WATCH instructions');app.thenPromptContains('mock instructions');
});
test('enabling a custom guide injects its configured content',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('review','CUSTOM CONTENT');
 await app.choose(['review','Save']);
 await app.run();
 app.thenPromptContains('CUSTOM CONTENT');
});
test('custom guide content preserves multiple paragraphs and formatting',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('review','First paragraph\n\n- Fixture bullet\n- Second bullet');
 await app.choose(['review','Save']);
 await app.run();
 app.thenPromptContains('First paragraph\n\n- Fixture bullet\n- Second bullet');
});
test('disabled custom guides contribute no prompt content',async t=>{
 const app=await createGuidesDriver(t);
 await app.defineCustomStep('review','CUSTOM CONTENT');
 await app.run();
 app.thenPromptExcludes('CUSTOM CONTENT');
});
test('multiple popup toggles save a minimal patch; other sections survive',async t=>{
 const app=await createGuidesDriver(t);await app.discover();app.thenDiscoveredCount(1);
 await app.setGlobalOverrides({note:'global unchanged',steps:{mock:{enabled:true}}});
 await app.choose(['mock','commit','Save']);app.thenInitialChecks({mock:true,scenario:true,commit:true,preview:true});app.thenScopeLabel('project');
 await app.thenProjectConfig({steps:{mock:{enabled:false},commit:{enabled:false}}});
 await app.thenGlobalOverrides({note:'global unchanged',steps:{mock:{enabled:true}}});
 await app.run();app.thenPromptContains('preview instructions');app.thenOtherSectionPreserved();
 await app.status();app.thenNotificationContains('/reload');
 await app.discover();app.thenDiscoveredCount(0);
});
test('bare guides rejects without opening or writing; project is the project selector',async t=>{
 const app=await createGuidesDriver(t);
 await app.invoke('');app.thenNoDialog();app.thenNotificationContains('Usage: /guides [project|global|session|status|preview]');
 await app.thenNoProjectConfig();
 await app.setGlobalOverrides({note:'keep'});
 await app.choose(['mock','Save'],'project');
 await app.thenProjectConfig({steps:{mock:{enabled:false}}});
 await app.thenGlobalOverrides({note:'keep'});
});
test('Escape, Cancel and unchanged Save create no config',async t=>{
 for(const end of [undefined,'Cancel','Save']){const app=await createGuidesDriver(t);await app.choose(end==='Save'?['Save']:['mock',end]);await app.thenNoProjectConfig();}
});
test('global popup ignores project overrides; restoration only removes enablement',async t=>{
 const app=await createGuidesDriver(t);await app.setProject({steps:{mock:{enabled:false,prompt:null,skills:[]}}});
 await app.choose(['commit','Save'],'global');app.thenInitialChecks({mock:true});app.thenScopeLabel('global');
 await app.thenGlobalOverrides({steps:{commit:{enabled:false}}});
 await app.choose(['Restore','Save']);
 await app.thenProjectConfig({steps:{mock:{prompt:null,skills:[]}}});
});
test('status uses compact paths without provenance or informational footer',async t=>{
 const app=await createGuidesDriver(t);
 await app.status();app.thenNotificationContains('Skill discovery pending: run /reload.');
 await app.discover();await app.status();app.thenCompactStatus();
});
test('status preserves disabled states and absent resources',async t=>{
 const app=await createGuidesDriver(t);
 await app.setProject({steps:{mock:{enabled:false,prompt:null,skills:[]}}});
 await app.status();app.thenNotificationContains('mock: off\n  prompt: none\n  skills: none');
});
test('successful saves report only the abbreviated destination',async t=>{
 for(const [scope,destination] of [['project','~/project/.pi/guides.json'],['global','~/agent/guides.json']]){
  const app=await createGuidesDriver(t);await app.choose(['mock','Save'],scope);
  app.thenNotificationEquals('Saved: '+destination);
 }
});
test('unchanged saves retain the no-op message',async t=>{
 const app=await createGuidesDriver(t);await app.choose(['Save']);
 app.thenNotificationEquals('No guides changes.');
});
test('untrusted status retains its warning',async t=>{
 const app=await createGuidesDriver(t);app.setTrusted(false);await app.status();
 app.thenNotificationContains('(untrusted; ignored)');
});
test('status retains resource errors',async t=>{
 const app=await createGuidesDriver(t);await app.deletePrompt('mock');await app.status();
 app.thenNotificationContains('Guides unavailable:');app.thenNotificationContains('mock.md');
});
test('a configured guide remains independently enabled when the others are disabled',async t=>{
 const app=await createGuidesDriver(t);
 await app.setProject({steps:{mock:{enabled:false},commit:{enabled:false},preview:{enabled:false}}});
 await app.run();app.thenPromptContains('scenario instructions');app.thenPromptExcludes('mock instructions');app.thenPromptExcludes('commit instructions');app.thenPromptExcludes('preview instructions');app.thenOtherSectionPreserved();
});
test('all-off keeps the delegation protocol; prompt edits refresh without reload',async t=>{
 const app=await createGuidesDriver(t);await app.run();app.thenPromptContains('mock instructions');
 await app.editPrompt('mock','NEW');await app.run();app.thenPromptContains('NEW');
 await app.choose(['mock','scenario','commit','preview','Save']);await app.run();app.thenNoPrompt();app.thenOtherSectionPreserved();
 await app.discover();app.thenDiscoveredCount(0);
});
test('malformed project config is ignored when untrusted; project writes are refused',async t=>{
 const app=await createGuidesDriver(t);await app.setProject('{broken');app.setTrusted(false);
 await app.run();app.thenPromptContains('mock instructions');await app.choose();app.thenNoDialog();app.thenNotificationContains('trust');
 await app.choose(['mock','Save'],'global');await app.thenGlobalOverrides({steps:{mock:{enabled:false}}});
});
test('headless UI is refused; native discovery and injection still work',async t=>{
 const app=await createGuidesDriver(t);app.setUI(false);await app.choose();app.thenNoDialog();app.thenNotificationContains('interactive');
 await app.discover();app.thenDiscoveredCount(1);await app.run();app.thenPromptContains('mock instructions');
});
test('errors replace last-good guides content and clear discovery contributions',async t=>{
 const app=await createGuidesDriver(t);await app.run();await app.deletePrompt('mock');
 await app.run({sections:{other:'preserved',guides:'STALE'}});app.thenPromptContains('unavailable');app.thenPromptContains('mock.md');app.thenOtherSectionPreserved();
 await app.discover();app.thenDiscoveredCount(0);app.thenNotificationContains('mock.md');
});
test('unsupported runtime is explicit without full prompt replacement',async t=>{
 const app=await createGuidesDriver(t);await app.run({supported:false});app.thenNotificationContains('structured');app.thenNoLegacyFallback();
});
test('preview contains exactly prompt contributions, not lazy skill bodies',async t=>{
 const app=await createGuidesDriver(t);await app.preview();app.thenPreviewOnlyPrompts();
});
test('trust revoked while the popup is open prevents saving',async t=>{
 const app=await createGuidesDriver(t);await app.revokeTrustDuringSave();app.thenNotificationContains('trust');await app.thenNoProjectConfig();
});
test('concurrent edited-field changes reject saving',async t=>{
 const app=await createGuidesDriver(t);await app.toggleConcurrently('mock');app.thenNotificationContains('changed');await app.thenProjectConfig({steps:{mock:{enabled:false}}});
});
