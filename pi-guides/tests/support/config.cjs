// Test-owned configuration, not installable guide content or runtime defaults.
function fixtureConfig() {
 return {steps:Object.fromEntries(['mock','scenario','commit','preview'].map(name=>[name,{
  enabled:true,
  prompt:`guides/prompts/${name}.md`,
  skills:name==='mock'?['guides/skills/mockup-first/SKILL.md']:[],
 }]))};
}
module.exports={fixtureConfig};
