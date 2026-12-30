import test from 'node:test'
import assert from 'node:assert/strict'
import {metadata,restore} from '../extension/core.js'
import {repoName,scan,fileURL,fetchScript,available,installUpdate,mergeImport,parallel} from '../extension/repositories.js'

test('GitHub repository inputs and encoded public downloads',async t => {
  assert.equal(repoName('https://github.com/org/project.git/'),'org/project')
  for (const bad of ['https://example.com/o/r','https://user@github.com/o/r','o/..','o/a/b','o/x?y'])
    assert.throws(() => repoName(bad))
  const requests = []
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.equal(options.headers.Authorization,undefined)
    assert.equal(options.redirect,'error')
    requests.push(url)
    if (url.includes('/commits/')) return Response.json({sha:'abc',commit:{tree:{sha:'def'}}})
    if (url.includes('/trees/')) return Response.json({tree:[
      {type:'blob',path:'src/a #.user.js'}, {type:'blob',path:'a.js',mode:'120000'}, {type:'blob',path:'README.md'}
    ]})
    return new Response('window.demo = 1')
  })
  const {files,sha} = await scan('org/project','fix/test','')
  assert.equal(files.length,1)
  assert.equal(requests[1],'https://api.github.com/repos/org/project/git/trees/def?recursive=1')
  const current = await fetchScript({repo:files[0]},'',undefined,sha)
  assert.equal(requests[2],'https://raw.githubusercontent.com/org/project/abc/src/a%20%23.user.js')
  assert.equal(available({...current,repo:files[0]},current),false)
})

test('links existing local entries without changing storage IDs or customizations',() => {
  const repo = {name:'o/r',branch:'main',path:'core.js'}
  const code = '// ==UserScript==\n// @id core\n// @storage local\n// ==/UserScript==\nvoid 1'
  const db = {scripts:[{id:'local',group:'g',version:'44',code,enabled:true,history:[]}]}
  const file = {repo,code:code.replace('void 1','void 2'),version:'43',url:fileURL(repo),group:'g'}
  mergeImport(db,[file],true)
  assert.equal(db.scripts.length,1)
  const s = db.scripts[0]
  assert.equal(s.id,'local')
  assert.equal(s.code,code)
  assert.equal(available(s,file),false)
  assert.throws(() => installUpdate(s,{code:'void 1',version:'45'}),/Local storage/)
  const next = installUpdate(s,{code:file.code,version:'45'})
  assert.equal(next.enabled,true)
  assert.equal(restore(next,next.history[0]).code,code)
})

test('repository batch cancellation prevents committing a partial result',async () => {
  const controller = new AbortController()
  await assert.rejects(parallel([1,2,3],controller.signal,async () => controller.abort()),{name:'AbortError'})
})

test('repository dependencies run first',() => {
  const db = {scripts:[]}
  const scripts = [['feature','core'],['core','']].map(([id,dep]) => ({
    url:'https://example.org/'+id,
    code:['// ==UserScript==','// @id '+id,'// @depends '+dep,'// ==/UserScript=='].join('\n')
  }))
  mergeImport(db,scripts,false)
  assert.deepEqual(db.scripts.map(s => metadata(s.code).id),['core','feature'])
})
