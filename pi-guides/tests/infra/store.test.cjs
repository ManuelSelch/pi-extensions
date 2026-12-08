const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {load, plain} = require('../support/load.cjs');
const { GuidesStore } = load('infra/store.ts');
async function fixture(t) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'guides-store-')));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  const agent=path.join(dir,'agent'),cwd=path.join(dir,'project');
  await fs.mkdir(agent); await fs.mkdir(cwd);
  const store=new GuidesStore(agent);
  const write=async(file,value)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(value));};
  const starter=JSON.parse(await fs.readFile(path.join(__dirname,'../../../guide-content/guides.example.json'),'utf8'));
  await write(path.join(agent,'guides.json'),starter);
  return {agent,cwd,store,write};
}
test('missing configuration means no guides and creates no files', async t=>{
 const {store,cwd,agent}=await fixture(t);
 await fs.rm(path.join(agent,'guides.json'));
 const snapshot=await store.load(cwd,true);
 assert.deepEqual(plain(snapshot.resolved),{});
 assert.deepEqual(plain(await store.resources(snapshot.resolved)),{prompt:'',skillPaths:[]});
 assert.deepEqual(await fs.readdir(agent),[]);
 assert.deepEqual(await fs.readdir(cwd),[]);
});

test('rereads only installed configuration and anchors resources to its declaring file',async t=>{
 const {agent,cwd,store,write}=await fixture(t);
 const file=path.join(agent,'guides.json');
 await write(file,{steps:{review:{enabled:true,prompt:'custom.md',skills:['custom/SKILL.md']}}});
 const initial=await store.load(cwd,true);
 assert.deepEqual(Object.keys(initial.resolved),['review']);
 assert.equal(initial.resolved.review.prompt,path.join(agent,'custom.md'));
 assert.deepEqual(plain(initial.resolved.review.skills),[path.join(agent,'custom/SKILL.md')]);
 assert.equal(initial.resolved.review.sources.skills,file);
 await write(file,{steps:{review:{prompt:'changed.md'}}});
 const changed=await store.load(cwd,true);
 assert.equal(changed.resolved.review.enabled,false);
 assert.equal(changed.resolved.review.prompt,path.join(agent,'changed.md'));
 assert.deepEqual(plain(changed.resolved.review.skills),[]);
});

test('partial configurations are valid and malformed installed configuration reports its path',async t=>{
 const {agent,cwd,store,write}=await fixture(t);
 const file=path.join(agent,'guides.json');
 await write(file,{steps:{review:{enabled:true}}});
 assert.equal((await store.load(cwd,true)).resolved.review.prompt,null);
 await fs.writeFile(file,'{broken');
 await assert.rejects(store.load(cwd,true),/guides.json/);
});
test('global popup saves retain fully explicit mappings and unrelated values',async t=>{
 const {agent,cwd,store,write}=await fixture(t);
 const file=path.join(agent,'guides.json');
 const config={note:'keep',steps:{mock:{enabled:false,prompt:null,skills:[]},scenario:{enabled:true,prompt:'mine.md',skills:['mine/SKILL.md']}}};
 await write(file,config);await store.save(await store.load(cwd,true,'global'),{scenario:false});
 config.steps.scenario.enabled=false;
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),config);
});
test('resolves inherited paths at their declaring file and never reads untrusted project config',async t=>{
 const {store,cwd,agent,write}=await fixture(t);
 await write(path.join(agent,'guides.json'),{steps:{mock:{prompt:'global.md',enabled:false}}});
 await write(path.join(cwd,'.pi/guides.json'),{steps:{mock:{skills:['local/SKILL.md']}}});
 const s=await store.load(cwd,true);
 assert.equal(s.resolved.mock.prompt,path.join(agent,'global.md'));
 assert.equal(s.resolved.mock.skills[0],path.join(cwd,'.pi/local/SKILL.md'));
 await fs.writeFile(path.join(cwd,'.pi/guides.json'),'{broken');
 assert.equal((await store.load(cwd,false)).resolved.mock.enabled,false);
 await assert.rejects(store.load(cwd,true),/guides.json/);
 await assert.rejects(store.load(cwd,false,'project',true),/trust/);
});
test('skips disabled missing resources and preserves separate prompt ownership while deduplicating skills',async t=>{
 const {store,cwd,write,agent}=await fixture(t);
 const prompt=path.join(agent,'one.md'),skill=path.join(agent,'one/SKILL.md');
 await fs.writeFile(prompt,'same prompt');await fs.mkdir(path.dirname(skill));await fs.writeFile(skill,'---\nname: one\ndescription: test\n---\nbody');
 await fs.symlink(prompt,path.join(agent,'alias.md'));
 await write(path.join(agent,'guides.json'),{steps:{mock:{enabled:true,prompt:'one.md',skills:['one/SKILL.md']},scenario:{enabled:true,prompt:'alias.md',skills:['one/SKILL.md']},commit:{enabled:false,prompt:'missing.md'},preview:{enabled:false}}});
 const resources=await store.resources((await store.load(cwd,true)).resolved);
 assert.deepEqual(plain(resources.skillPaths),[skill]);
 assert.equal(resources.prompt,`<guide id="mock">\n## mock\nsame prompt\nGuide-owned skill: ${skill}\n</guide>\n\n<guide id="scenario">\n## scenario\nsame prompt\nGuide-owned skill: ${skill}\n</guide>`);
 await fs.rm(skill);await assert.rejects(store.resources((await store.load(cwd,true)).resolved),/SKILL.md/);
});
test('skills-only guides retain an ownership block without eagerly injecting skill bodies',async t=>{
 const {store,cwd,write,agent}=await fixture(t);
 const skill=path.join(agent,'review/SKILL.md');
 await fs.mkdir(path.dirname(skill));
 await fs.writeFile(skill,'---\nname: review\ndescription: Review\n---\nPRIVATE BODY');
 await write(path.join(agent,'guides.json'),{steps:{review:{enabled:true,skills:['review/SKILL.md']}}});
 const resources=await store.resources((await store.load(cwd,true)).resolved);
 assert.deepEqual(plain(resources.skillPaths),[skill]);
 assert.ok(resources.prompt.includes('<guide id="review">'));
 assert.ok(resources.prompt.includes(`Guide-owned skill: ${skill}`));
 assert.ok(!resources.prompt.includes('PRIVATE BODY'));
});

test('saves minimal patches, preserves unknown and resource fields, and supports inheritance reset',async t=>{
 const {store,cwd,write}=await fixture(t);const file=path.join(cwd,'.pi/guides.json');
 await write(file,{note:'keep',steps:{mock:{prompt:null,skills:[],extra:4}}});
 const s=await store.load(cwd,true);
 await store.save(s,{mock:false});
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{note:'keep',steps:{mock:{prompt:null,skills:[],extra:4,enabled:false}}});
 await store.save(await store.load(cwd,true),{mock:null});
 assert.equal(JSON.parse(await fs.readFile(file,'utf8')).steps.mock.enabled,undefined);
});
test('rejects edited-field conflicts but merges unrelated concurrent edits',async t=>{
 const {store,cwd,write}=await fixture(t);const file=path.join(cwd,'.pi/guides.json');const s=await store.load(cwd,true);
 await write(file,{steps:{mock:{enabled:false}}});
 await assert.rejects(store.save(s,{mock:false}),/changed/);
 await store.save(s,{scenario:false});
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')).steps,{mock:{enabled:false},scenario:{enabled:false}});
});
test('manual edits during the atomic write are detected and owned temporary files/locks are released',async t=>{
 const {cwd,agent,write}=await fixture(t);const file=path.join(cwd,'.pi/guides.json');
 await write(file,{steps:{}});
 const {GuidesStore: InterferedStore}=load('infra/store.ts',{'node:fs/promises':{...fs,writeFile:async(target,...args)=>{
  await fs.writeFile(target,...args);
  if(target.startsWith(file+'.')&&target.endsWith('.tmp'))await fs.writeFile(file,JSON.stringify({note:'external edit'}));
 }}});
 const store=new InterferedStore(agent);const snapshot=await store.load(cwd,true);
 await assert.rejects(store.save(snapshot,{mock:false}),/changed during save/);
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{note:'external edit'});
 assert.deepEqual(await fs.readdir(path.dirname(file)),['guides.json']);
});
test('no-op saves create nothing, invalid files stay untouched, locks are never stolen',async t=>{
 const {store,cwd,write}=await fixture(t);const file=path.join(cwd,'.pi/guides.json');const s=await store.load(cwd,true);
 assert.equal(await store.save(s,{}),false);await assert.rejects(fs.stat(path.dirname(file)),/ENOENT/);
 await write(file,{steps:{}});await fs.mkdir(file+'.lock');
 await assert.rejects(store.save(s,{mock:false}),/busy/);assert.ok(await fs.stat(file+'.lock'));
 await fs.rm(file+'.lock',{recursive:true});await fs.writeFile(file,'{broken');
 await assert.rejects(store.save(s,{mock:false}),/guides.json/);assert.equal(await fs.readFile(file,'utf8'),'{broken');
 await assert.rejects(fs.stat(file+'.lock'),/ENOENT/);
});
