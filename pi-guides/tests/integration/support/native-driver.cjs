const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const root=path.resolve(__dirname,'../../../..');
async function createNativeDriver(t) {
 const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'guides-native-')));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const agent=path.join(dir,'agent'),cwd=path.join(dir,'project');
 await fs.mkdir(path.join(agent,'guides/skills/mockup-first'),{recursive:true});
 await fs.mkdir(path.join(agent,'guides/prompts'),{recursive:true});
 await fs.mkdir(cwd);
 await fs.writeFile(path.join(agent,'guides/skills/mockup-first/SKILL.md'),'---\nname: native-fixture\ndescription: Native guides skill\n---\nPRIVATE SKILL BODY');
 await fs.writeFile(path.join(agent,'guides/prompts/mock.md'),'NATIVE MOCK');
 await fs.writeFile(path.join(agent,'guides.json'),JSON.stringify({steps:{mock:{enabled:true,prompt:'guides/prompts/mock.md',skills:['guides/skills/mockup-first/SKILL.md']}}}));
 let result;
 return {
  async runNativeSession(sdkPath){
   const {stdout}=await promisify(execFile)(process.execPath,[path.join(__dirname,'native-session.mjs'),sdkPath,agent,cwd,path.join(root,'pi-guides/index.ts')],
    {cwd,env:{...process.env,PI_CODING_AGENT_DIR:agent},timeout:60000});
   result=JSON.parse(stdout.trim().split('\n').at(-1));
  },
  thenNativeGuidesWorks(){assert.equal(result.skillsRemoved,true);assert.equal(result.lazy,true);assert.equal(result.popup,true);assert.equal(result.promptSections,true);},
 };
}
module.exports={createNativeDriver};
