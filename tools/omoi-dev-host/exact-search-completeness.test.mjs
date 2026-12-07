#!/usr/bin/env node
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
// The fixture and searches always target this source checkout, not an
// The fixture is isolated from any configured project root.
process.env.OMOI_PROJECT_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..')
const stateDir=await mkdtemp(path.join(os.tmpdir(),'devhost-exact-search-state-'))
process.env.OMOI_DEV_HOST_STATE_DIR=stateDir
process.env.OMOI_DEV_HOST_DISABLE_AUDIT='1'
const {handleRequest,PROJECT_ROOT}=await import('./core.mjs')
const execFileAsync=promisify(execFile)

 const root=await mkdtemp(path.join(PROJECT_ROOT,'tools','omoi-dev-host','.exact-search-fixture-'))
const query='OMOI_SEARCH_COMPLETENESS_PROBE_G395'
const scope=path.relative(PROJECT_ROOT,root).split(path.sep).join('/')
let id=0
async function fixture(name,count){
 const file=path.join(root,name)
 await writeFile(file,Array.from({length:count},(_,i)=>`${query} item-${String(i).padStart(4,'0')}`).join('\n')+'\n','utf8')
 return path.relative(PROJECT_ROOT,file).split(path.sep).join('/')
}
async function search(relativeScope,extra={}){
 const response=await handleRequest({
  id:`cap-g395-${++id}`,version:1,tool:'exact_search',
  args:{query,scope:relativeScope,maxPerFile:5,limit:200,...extra}
 })
 assert.equal(response.ok,true,JSON.stringify(response.error))
 return response.result
}
try{
 const five=await fixture('a-five.txt',5)
 const six=await fixture('b-six.txt',6)
 const two=await fixture('c-two.txt',2)
 await test('one-file exactly N hits: ambiguous cap is never reported complete',async()=>{
  const s=await search(five)
  assert.equal(s.matches.length,5)
  assert.equal(s.perFileCapMaybeReached,true)
  assert.equal(s.totalMatches,null)
  assert.equal(s.totalMatchesExact,false)
  assert.equal(s.truncated,true)
  assert.equal(s.hasMore,false)
  assert.equal(s.nextOffset,null)
 })
 await test('one-file N+1 hits: N returned, but omitted hit is not called exhaustive',async()=>{
  const s=await search(six)
  assert.equal(s.matches.length,5)
  assert.equal(s.perFileCapMaybeReached,true)
  assert.equal(s.totalMatches,null)
  assert.equal(s.totalMatchesExact,false)
  assert.equal(s.truncated,true)
  assert.equal(s.hasMore,false)
 })
 await test('one-file colon-number suffix does not forge distinct filename groups',async()=>{
  const named=await fixture('d-colon.txt',6)
  await writeFile(path.join(root,'d-colon.txt'),
   Array.from({length:6},(_,i)=>`${query} data:${2026+i}:entry`).join('\n')+'\n','utf8')
  const s=await search(named)
  assert.equal(s.matches.length,5)
  assert.equal(s.perFileCapMaybeReached,true)
  assert.equal(s.totalMatchesExact,false)
  assert.equal(s.hasMore,false)
 })
 await test('zero or invalid per-file caps never return a false empty complete result',async()=>{
  const zero=await search(six,{maxPerFile:0})
  assert.equal(zero.matches.length,1)
  assert.equal(zero.perFileCapMaybeReached,true)
  assert.equal(zero.totalMatchesExact,false)
  const negative=await search(six,{maxPerFile:-10})
  assert.equal(negative.matches.length,1)
  assert.equal(negative.totalMatchesExact,false)
  const invalid=await search(two,{maxPerFile:'NaN'})
  assert.equal(invalid.matches.length,2)
  assert.equal(invalid.totalMatchesExact,true)
 })
 await test('under cap remains exact when no other file can be clipped',async()=>{
  const s=await search(two)
  assert.equal(s.matches.length,2)
  assert.equal(s.perFileCapMaybeReached,false)
  assert.equal(s.totalMatches,2)
  assert.equal(s.totalMatchesExact,true)
  assert.equal(s.truncated,false)
 })
 await test('multi-file cap makes whole search incomplete without inventing a next page',async()=>{
  const s=await search(scope,{limit:200})
  assert.equal(s.capturedMatches,17)
  assert.equal(s.perFileCapMaybeReached,true)
  assert.equal(s.totalMatches,null)
  assert.equal(s.totalMatchesExact,false)
  assert.equal(s.truncated,true)
  assert.equal(s.hasMore,false)
  assert.equal(s.nextOffset,null)
 })
 await test('offset and limit refer only to captured matches, not missed per-file hits',async()=>{
  const first=await search(scope,{limit:3,offset:0})
  assert.equal(first.returned,3)
  assert.equal(first.hasMore,true)
  assert.equal(first.nextOffset,3)
  assert.equal(first.totalMatchesExact,false)
  const later=await search(scope,{offset:15,limit:3})
  assert.equal(later.returned,2)
  assert.equal(later.hasMore,false)
  assert.equal(later.nextOffset,null)
  assert.equal(later.truncated,true)
  assert.equal(later.totalMatches,null)
 })
 await test('hard capture 500 preserves real paging but rejects exhaustive claim',async()=>{
  const longA=await fixture('hard-a.txt',300)
  const longB=await fixture('hard-b.txt',300)
  const s=await search(scope,{maxPerFile:400,limit:200})
  assert.equal(s.capturedMatches,500)
  assert.equal(s.hardLimitReached,true)
  assert.equal(s.totalMatchesExact,false)
  assert.equal(s.totalMatches,null)
  assert.equal(s.hasMore,true)
  assert.equal(s.nextOffset,200)
  const beyond=await search(scope,{maxPerFile:400,offset:500,limit:5})
  assert.equal(beyond.matches.length,0)
  assert.equal(beyond.hasMore,false)
  assert.equal(beyond.nextOffset,null)
  assert.equal(beyond.truncated,true)
  assert.ok(longA&&longB)
 })
 await test('semantic lookup safely falls back to lexical exact_search if Serena is unavailable',async()=>{
  const file=path.join(root,'lexical-fixture.ts')
  const symbol='OMOI_G395_SYMBOL_LEXICAL_FALLBACK'
  await writeFile(file,`const ${symbol} = 'safe-local-test'\n`,'utf8')
  const relativeFile=path.relative(PROJECT_ROOT,file).split(path.sep).join('/')
   const source=pathToFileURL(path.join(PROJECT_ROOT,'tools','omoi-dev-host','core.mjs')).href
  const script=`import {handleRequest} from ${JSON.stringify(source)};\n`+
   `const response=await handleRequest(${JSON.stringify({id:'g395-lexical',version:1,tool:'find_symbol',args:{query:symbol,scope:relativeFile,precise:true}})});\n`+
   `console.log(JSON.stringify(response));`
  const {stdout}=await execFileAsync(process.execPath,['--input-type=module','-e',script],{
   cwd:PROJECT_ROOT,timeout:15000,env:{...process.env,
    OMOI_PROJECT_ROOT:PROJECT_ROOT,OMOI_SERENA_EXE:path.join(root,'missing-serena')}
  })
  const response=JSON.parse(stdout.trim())
  assert.equal(response.ok,true,JSON.stringify(response.error))
  assert.equal(response.result.backend,'lexical-fallback')
  assert.ok(response.result.matches.some(line=>line.includes(symbol)))
 })
}finally{
 await rm(root,{recursive:true,force:true})
 await rm(stateDir,{recursive:true,force:true})
}
