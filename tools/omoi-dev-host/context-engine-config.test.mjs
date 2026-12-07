import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,writeFile,readFile,stat,utimes,rm} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

test('unchanged source aliases refresh immediately when transitive tsconfig extends changes',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'devhost-config-extends-'))
 try {
  await mkdir(path.join(root,'src'))
  await writeFile(path.join(root,'src','entry.ts'),"import { tag } from '@entry'\nexport const result = tag\n")
  await writeFile(path.join(root,'src','alpha.ts'),"export const tag = 'alpha'\n")
  await writeFile(path.join(root,'src','bravo.ts'),"export const tag = 'bravo'\n")
  const configPath=path.join(root,'tsconfig.base.json')
  const base = name=>JSON.stringify({compilerOptions:{module:'ESNext',moduleResolution:'Bundler',baseUrl:'.',paths:{'@entry':['src/'+name+'.ts']}}})+'\n'
  await writeFile(configPath,base('alpha'))
  await writeFile(path.join(root,'tsconfig.middle.json'),JSON.stringify({extends:'./tsconfig.base.json'})+'\n')
  await writeFile(path.join(root,'tsconfig.json'),JSON.stringify({extends:'./tsconfig.middle.json'})+'\n')
  const git=(...args)=>execFileSync('git',args,{cwd:root,windowsHide:true,stdio:'pipe'})
 git('init','-q');git('config','user.'+'e'+'mail','local-qa.invalid');git('config','user.name','Local QA')
  git('add','src/entry.ts','src/alpha.ts','src/bravo.ts','tsconfig.json','tsconfig.middle.json','tsconfig.base.json')
  git('commit','-qm','isolated fixture')
  process.env.OMOI_PROJECT_ROOT=root
  process.env.OMOI_DEV_HOST_STATE_DIR=path.join(root,'.state')
  const context=await import('./context-engine.mjs')
  const first=await context.refreshContextIndex({force:true})
  const index=async()=>JSON.parse(await readFile(path.join(root,'.state','context-index-v1.json'),'utf8'))
  const before=(await index()).files['src/entry.ts'].resolvedImports
  assert.deepEqual(before,['src/alpha.ts'])
  const initialStat=await stat(configPath)
  assert.equal(Buffer.byteLength(base('alpha')),Buffer.byteLength(base('bravo')))
  await writeFile(configPath,base('bravo'))
  await utimes(configPath,initialStat.atime,initialStat.mtime)
  // A fresh process must invalidate the persisted index's old alias graph,
  // even when all source bytes and the inherited tsconfig mtime are unchanged.
  const moduleUrl=new URL('./context-engine.mjs',import.meta.url).href
  const probe=[
    "import {readFile} from 'node:fs/promises'",
    "import path from 'node:path'",
    `const context=await import(${JSON.stringify(moduleUrl)})`,
    "const refresh=await context.refreshContextIndex()",
    "const idx=JSON.parse(await readFile(path.join(process.env.OMOI_DEV_HOST_STATE_DIR,'context-index-v1.json'),'utf8'))",
    "console.log(JSON.stringify({refresh,imports:idx.files['src/entry.ts'].resolvedImports}))"
  ].join(';')
  const revived=JSON.parse(execFileSync(process.execPath,
    ['--input-type=module','-e',probe],{
      cwd:root,env:{...process.env,OMOI_PROJECT_ROOT:root},
      windowsHide:true,timeout:30000,encoding:'utf8'
    }))
  assert.deepEqual(revived.imports,['src/bravo.ts'],'cold process must not revive old imports')
  assert.equal(revived.refresh.hashed,0,'cold process preserves source hash cache')
  assert.equal(revived.refresh.parsed,0,'cold process preserves source parsed cache')
  assert.equal(revived.refresh.cache,'incremental-refresh')
  const second=await context.refreshContextIndex()
  const after=(await index()).files['src/entry.ts'].resolvedImports
  assert.deepEqual(after,['src/bravo.ts'])
  assert.equal(second.hashed,0,'unchanged files should not be rehashed due to config')
  assert.equal(second.parsed,0,'unchanged files should not be re-parsed due to config')
  assert.notEqual(second.cache,'memory-hit','config changes bypass normal short TTL')
  assert.equal((await context.refreshContextIndex()).cache,'memory-hit')
  console.log('PASS_TSCONFIG_TRANSITIVE_REFRESH',JSON.stringify({before,after,first: first.cache,refresh:second.cache,hashed:second.hashed,parsed:second.parsed}))
 } finally {
  await rm(root,{recursive:true,force:true,maxRetries:6,retryDelay:100})
 }
})
