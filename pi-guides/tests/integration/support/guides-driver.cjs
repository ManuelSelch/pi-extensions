const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { load } = require('../../support/load.cjs');
async function createGuidesDriver(t) {
 const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'guides-dialog-')));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const agent=path.join(dir,'agent'),cwd=path.join(dir,'project');
 const write=async(file,value)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,typeof value==='string'?value:JSON.stringify(value));};
 await fs.mkdir(cwd,{recursive:true});
 for (const s of ['mock','scenario','commit','preview']) await write(path.join(agent,'guides/prompts',s+'.md'),s==='scenario'?'Write scenarios and wait for explicit approval before implementing; applies independently of other guides.':s+' instructions');
 await write(path.join(agent,'guides/prompts/preview.md'),await fs.readFile(path.join(__dirname,'../../../../guide-content/prompts/preview.md'),'utf8'));
 for (const s of ['mockup-first']) await write(path.join(agent,'guides/skills',s,'SKILL.md'),'---\nname: '+s.split('/').at(-1)+'\ndescription: Example\n---\nSECRET SKILL BODY');
 const starter=JSON.parse(await fs.readFile(path.join(__dirname,'../../../../guide-content/guides.example.json'),'utf8'));
 const withStarter=value=>({...starter,...value,steps:Object.fromEntries([...new Set([...Object.keys(starter.steps),...Object.keys(value.steps??{})])].map(step=>[step,{...starter.steps[step],...value.steps?.[step]}]))});
 await write(path.join(agent,'guides.json'),starter);
 const commands=new Map(),events=new Map(),notifications=[],dialogs=[];let choices=[],trusted=true,hasUI=true,lastEvent,discovered,branch=[],firstPrompt;
 let streaming=false,pending=[];
 const pi={registerCommand:(name,definition)=>commands.set(name,definition),on:(name,fn)=>events.set(name,fn),sendMessage:message=>{const entry={type:'custom_message',...message};if(streaming)pending.push(entry);else branch.push(entry);}};
 load('index.ts',{'@earendil-works/pi-coding-agent':{getAgentDir:()=>agent},'node:os':{...os,homedir:()=>dir}}).default(pi);
 const ctx=()=>({cwd,hasUI,waitForIdle:async()=>{streaming=false;branch.push(...pending);pending=[];},sessionManager:{getBranch:()=>branch},isProjectTrusted:()=>trusted,ui:{notify:(text,type)=>notifications.push({text,type}),select:async(title,options)=>{
   dialogs.push({title,options:[...options]});
   const choice=choices.shift();
   if (typeof choice==='function') return choice(options);
   if (choice===undefined) return undefined;
   const found=options.find(o=>o===choice||o.endsWith(' '+choice));
   assert.ok(found,'Missing option '+choice);return found;
 }}});
 return {
  async toggleSessionStep(step){choices=[step,'Save'];await commands.get('guides').handler('session',ctx());assert.equal(choices.length,0);},
  async thenSessionStepEnabled(step, enabled){choices=['Cancel'];await commands.get('guides').handler('session',ctx());assert.ok(dialogs.at(-1).options.includes(`[${enabled?'x':' '}] ${step}`));},
  async thenGuidesTransitionMessage(step, enabled){const message=branch.at(-1);assert.equal(message.display,false);assert.ok(message.content.includes(`Guide state update: \`${step}\` is ${enabled?'enabled':'disabled'} for this session.`));assert.ok(message.content.includes('<guide-state-update>'));assert.ok(message.content.includes('Independently applicable instructions remain unchanged.'));if(enabled)assert.ok(message.content.includes(`<guide id="${step}">`));},
  shouldDelegateGuideState(){const prompt=lastEvent.systemPromptOptions.sections.guides;assert.ok(prompt.includes('guides-session'));assert.ok(prompt.includes('Only enabled guides impose requirements'));assert.ok(prompt.includes('supersede earlier guide state'));},
  shouldKeepSystemContribution(){assert.equal(lastEvent.systemPromptOptions.sections.guides,firstPrompt);},
  async restoreSession(){choices=['Restore','Save'];await commands.get('guides').handler('session',ctx());},
  async shouldHaveNoSessionOverrides(){const entry=branch.at(-1);assert.ok(Object.values(entry.details.changes).every(value=>value===null));},
  shouldReleaseSessionOverride(step, enabled){const message=branch.at(-1);assert.ok(message.content.includes(`Guide state update: \`${step}\` follows configured enablement again (currently ${enabled?'enabled':'disabled'}).`));assert.ok(message.content.includes('Session override cleared'));assert.ok(message.content.includes('Later base system contributions supersede this snapshot'));},
  async restoreWhileDisablePending(step){streaming=true;pi.sendMessage({customType:'guides-session',content:'Queued disable',details:{changes:{[step]:false}},display:false});choices=['Restore','Save'];await commands.get('guides').handler('session',ctx());},
  shouldPreviewExclude(text){assert.ok(!notifications.at(-1).text.includes(text));},
  shouldPreviewContain(text){assert.ok(notifications.at(-1).text.includes(text));},
  async thenCachedPrefixPreserved(){
   assert.equal(lastEvent.systemPromptOptions.sections.guides,firstPrompt);
   assert.equal(branch.at(-1).customType,'guides-session');
   const {createNativeDriver}=require('./native-driver.cjs');
   const native=await createNativeDriver(t);
   const sdk=process.env.PI_GUIDES_SDK_ENTRIES?.split(path.delimiter)[0] ?? path.resolve(__dirname,'../../../../../git/pi-chat/node_modules/@earendil-works/pi-coding-agent/dist/index.js');
   await native.runNativeSession(sdk);
   native.thenNativeGuidesWorks();
  },
  async startNewSession(){branch=[];},
  saveBranch(){return structuredClone(branch);},
  selectBranch(entries){branch=structuredClone(entries);},
  async disableAllProjectGuides(){await write(path.join(cwd,'.pi/guides.json'),{steps:Object.fromEntries(Object.keys(starter.steps).map(name=>[name,{enabled:false}]))});},
  async defineCustomStep(name, content){await write(path.join(agent,'guides/prompts',name+'.md'),content);await write(path.join(agent,'guides.json'),withStarter({steps:{[name]:{enabled:false,prompt:'guides/prompts/'+name+'.md',skills:[]}}}));},
  async installKaneoGuides(){const prompt=await fs.readFile(path.join(__dirname,'../../../../guide-content/prompts/kaneo.md'),'utf8');await write(path.join(agent,'guides/prompts/kaneo.md'),prompt);await write(path.join(agent,'guides.json'),withStarter({steps:{kaneo:{enabled:false,prompt:'guides/prompts/kaneo.md',skills:[]}}}));},
  thenKaneoTaskMaintenanceGuidance(){const text=lastEvent.systemPromptOptions.sections.guides;for(const phrase of ['Kaneo MCP server','status','verification','approval'])assert.ok(text.includes(phrase),phrase);},
  thenKaneoDiscoveryGuidance(){const text=lastEvent.systemPromptOptions.sections.guides;for(const phrase of ['propose separate backlog items','blocks','related','subtask','speculative'])assert.ok(text.includes(phrase),phrase);},
  thenKaneoGuidanceAbsent(){assert.ok(!(lastEvent.systemPromptOptions.sections.guides??'').includes('Kaneo MCP server'));},
  async setProject(value){await write(path.join(cwd,'.pi/guides.json'),value);},
  async setGlobalOverrides(value){await write(path.join(agent,'guides.json'),withStarter(value));},
  async removeGlobalConfig(){await fs.rm(path.join(agent,'guides.json'));},
  shouldHaveNoGuideBlocks(){assert.ok(!lastEvent.systemPromptOptions.sections.guides.includes('<guide id='));},
  async deletePrompt(step){await fs.rm(path.join(agent,'guides/prompts',step+'.md'));},
  async editPrompt(step,text){await write(path.join(agent,'guides/prompts',step+'.md'),text);},
  setTrusted(value){trusted=value;},setUI(value){hasUI=value;},
  async discover(){discovered=await events.get('resources_discover')({cwd,reason:'startup'},ctx());return discovered;},
  async run({supported=true,sections={other:'preserved'}}={}){lastEvent={systemPromptOptions:supported?{sections}:{}};await events.get('before_agent_start')(lastEvent,ctx());if(firstPrompt===undefined)firstPrompt=sections.guides;return lastEvent;},
  async choose(actions=[],scope='project'){choices=[...actions];await commands.get('guides').handler(scope,ctx());assert.equal(choices.length,0);},
  async invoke(args=''){await commands.get('guides').handler(args,ctx());},
  async status(){await commands.get('guides').handler('status',ctx());},
  async preview(){await commands.get('guides').handler('preview',ctx());},
  thenGuidesOrder(steps){assert.deepEqual([...lastEvent.systemPromptOptions.sections.guides.matchAll(/^## ([a-z-]+)$/gm)].map(match=>match[1]),steps);},
  thenPromptContains(text){assert.ok(lastEvent.systemPromptOptions.sections.guides.includes(text));},
  thenPromptExcludes(text){assert.ok(!(lastEvent.systemPromptOptions.sections.guides ?? '').includes(text));},
  thenNoPrompt(){assert.ok(!lastEvent.systemPromptOptions.sections.guides.includes('<guide id='));assert.ok(lastEvent.systemPromptOptions.sections.guides.includes('Guide instruction protocol'));},
  thenOtherSectionPreserved(){assert.equal(lastEvent.systemPromptOptions.sections.other,'preserved');},
  thenDiscoveredCount(count){assert.equal(discovered.skillPaths.length,count);},
  thenNotificationContains(text){assert.ok(notifications.some(n=>n.text.includes(text)),JSON.stringify(notifications));},
  thenNotificationEquals(text){assert.equal(notifications.at(-1).text,text);},
  thenNoDialog(){assert.equal(dialogs.length,0);},
  thenInitialChecks(values){for(const [step,value]of Object.entries(values))assert.ok(dialogs[0].options.includes('['+(value?'x':' ')+'] '+step));},
  thenScopeLabel(scope){
   assert.equal(dialogs.at(-1).title,scope==='project'?'Guides project: ~/project/.pi/guides.json':'Guides global: ~/agent/guides.json');
   assert.equal(dialogs.at(-1).options.includes('Restore'),scope==='project');
   assert.ok(!dialogs.at(-1).options.includes('Restore inherited enablement'));
  },
  thenCompactStatus(){
   const text=notifications.at(-1).text;
   assert.ok(text.startsWith('Guides project: ~/project/.pi/guides.json'));
   for(const step of ['mock','scenario','commit','preview']){
    assert.ok(text.includes(step+': on\n'));
    assert.ok(text.includes('  prompt: ~/agent/guides/prompts/'+step+'.md'));
   }
   assert.ok(text.includes('  skills: ~/agent/guides/skills/mockup-first/SKILL.md'));
   assert.ok(text.includes('  skills: none'));
   assert.ok(text.includes('Configured guide skills: ~/agent/guides/skills/'));
   assert.ok(text.includes('Last submitted to Pi discovery: ~/agent/guides/skills/'));
   assert.ok(!text.includes(dir));
   for(const removed of ['(enabled:','(from ','Guides skill selection submitted;','Prompts refresh on the next run.','Previously read instructions remain in context;']) assert.ok(!text.includes(removed),text);
  },
  async thenProjectConfig(value){assert.deepEqual(JSON.parse(await fs.readFile(path.join(cwd,'.pi/guides.json'),'utf8')),value);},
  async thenGlobalOverrides(value){assert.deepEqual(JSON.parse(await fs.readFile(path.join(agent,'guides.json'),'utf8')),withStarter(value));},
  async thenNoProjectConfig(){await assert.rejects(fs.stat(path.join(cwd,'.pi/guides.json')),/ENOENT/);},
  thenPreviewOnlyPrompts(){const text=notifications.at(-1).text;assert.ok(text.includes('mock instructions'));assert.ok(!text.includes('SECRET'));},
  thenNoLegacyFallback(){assert.equal(lastEvent.systemPrompt,undefined);assert.equal(lastEvent.systemPromptOptions.appendSystemPrompt,undefined);},
  async revokeTrustDuringSave(){choices=['mock',()=>{trusted=false;return 'Save';}];await commands.get('guides').handler('project',ctx());},
  async toggleConcurrently(step){choices=[step,async options=>{await write(path.join(cwd,'.pi/guides.json'),{steps:{[step]:{enabled:false}}});return 'Save';}];await commands.get('guides').handler('project',ctx());},
 };
}
module.exports={createGuidesDriver};
