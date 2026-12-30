import test from 'node:test'
import assert from 'node:assert/strict'
import {lock,migrate,remember,session,storeKey,tokenFor,unlock} from '../extension/vault.js'

const memory = {}
globalThis.chrome = {storage:{session:{
  get:async () => memory,
  set:async obj => Object.assign(memory,obj),
  remove:async key => {delete memory[key]}
}}}

test('legacy migration, shared keys, lock and authenticated encryption',async () => {
  const pass = 'a sample test passphrase'
  const db = {scripts:[{token:'mock-first'},{token:'mock-first'},{token:'mock-other'},{}]}
  const secret = await migrate(db,pass)
  const {vault,scripts} = db
  assert.equal(vault.keys.length,2)
  assert.equal(scripts[0].keyId,scripts[1].keyId)
  assert.ok(!JSON.stringify(db).includes('mock-'))
  assert.ok(!JSON.stringify(db).includes(pass))
  assert.ok(!JSON.stringify(db).includes(secret))
  await remember(vault,secret)
  const id = scripts[0].keyId
  assert.equal(await tokenFor(vault,id),'mock-first')
  await lock()
  await assert.rejects(tokenFor(vault,id))
  await assert.rejects(unlock(vault,pass+'x'))
  assert.equal(await session(vault),null)
  await unlock(vault,pass)
  await storeKey(vault,'New name','mock-replacement',id)
  assert.equal(await tokenFor(vault,scripts[1].keyId),'mock-replacement')
  const changed = structuredClone(vault)
  changed.keys[1].data = changed.keys[0].data
  await assert.rejects(tokenFor(changed,id))
  assert.equal(await tokenFor(vault,''),'')
})
