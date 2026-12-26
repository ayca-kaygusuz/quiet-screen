import {app} from 'electron'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {start,saveViewing} from '../library.mjs'
app.setPath('appData',mkdtempSync(join(app.getPath('temp'),'quiet-screen-finish-')))
const timer=setTimeout(()=>done(Error('Finish UI check timed out')),35000)
function done(error){clearTimeout(timer);console.log(error?.stack??'PASS: partial third-run completion, live episode edits, ambiguous-log review, changed-log review and stale viewing protection.');app.exit(error?1:0)}
let fixture={id:'show',title:'Finish fixture',format:'TV series',year:'',imdb:'',episodic:true,active:null,history:[],episodes:[],seasons:[{season:1,count:2},{season:2,count:2}]}
fixture=saveViewing(fixture,'past',{id:'old',started:null,finished:null})
fixture=saveViewing(start(fixture,null,'second'),'finish',{id:'old-second',started:null,finished:null})
fixture=start(fixture,null,'third')
fixture.episodes.push({id:'third-pilot',season:1,episode:1,name:'Pilot',date:null,run:'third'})
app.once('browser-window-created',(_,window)=>window.webContents.once('did-finish-load',async()=>{
 const run=async code=>{try{return await window.webContents.executeJavaScript(code)}catch(error){throw Error('Renderer check failed: '+code,{cause:error})}}
 const apply=title=>run(`QuietScreenApp.apply({...QuietScreenApp.snapshot(),library:[${JSON.stringify(title)}]});document.querySelector('#titles button.row').click()`)
 const open=()=>run("[...document.querySelectorAll('#detail button')].find(b=>b.textContent==='Finish rewatch').click()")
 const submit=()=>run("document.querySelector('#view-form').requestSubmit()")
 const current=()=>run('QuietScreenApp.snapshot().library[0]')
 try{
  await apply(fixture);await open()
  // Metadata/progress can change while the dialog is open. Saving must use it.
  await run(`{const state=QuietScreenApp.snapshot();state.library[0].episodes.push({id:'new-live-log',season:2,episode:2,name:'Live log',date:null,run:'third'});QuietScreenApp.apply(state)}`)
  await submit()
  let result=await current()
  assert.equal(result.active,null);assert.equal(result.history.length,3)
  assert.equal(result.episodes.length,12)
  assert.equal(result.episodes.filter(e=>e.id==='new-live-log').length,1)
  assert.equal(result.episodes.filter(e=>e.run==='third'&&e.season===2&&e.episode===2).length,1)
  await submit();assert.equal((await current()).history.length,3)

  const ambiguous=structuredClone(fixture)
  ambiguous.episodes.push({id:'unassigned',season:1,episode:2,name:'Legacy',date:null,run:null})
  await apply(ambiguous);await open();await submit()
  assert.equal(await run("document.querySelector('#view-dialog').open"),true)
  assert.ok((await current()).active)
  await run("document.querySelector('[data-finish-episode=unassigned]').click();document.querySelector('#finish-reviewed').click()")
  // New ambiguous data requires a fresh review, even if the previous one passed.
  await run(`{const state=QuietScreenApp.snapshot();state.library[0].episodes.push({id:'older-unknown',season:2,episode:1,name:'Older',date:null,run:null});QuietScreenApp.apply(state)}`)
  await submit()
  assert.equal(await run("document.querySelector('#finish-reviewed').checked"),false)
  assert.match(await run("document.querySelector('#viewing-message').textContent"),/changed/)
  await run("document.querySelector('[data-finish-episode=unassigned]').click();document.querySelector('#finish-reviewed').click()")
  await run(`{const state=QuietScreenApp.snapshot();state.library[0].episodes.find(e=>e.id==='unassigned').date='2020-01-01';QuietScreenApp.apply(state)}`)
  await submit()
  assert.equal(await run("document.querySelector('#finish-reviewed').checked"),false)
  await run("document.querySelector('[data-finish-episode=unassigned]').click();document.querySelector('#finish-reviewed').click()")
  await submit();result=await current()
  assert.equal(result.episodes.filter(e=>e.run==='third').length,4)
  assert.equal(result.episodes.find(e=>e.id==='unassigned').run,'third')
  assert.equal(result.episodes.find(e=>e.id==='unassigned').date,'2020-01-01')
  assert.equal(result.episodes.find(e=>e.id==='older-unknown').run,null)
  assert.equal(result.history.length,3)

  await apply(fixture);await open()
  await run(`{const state=QuietScreenApp.snapshot();state.library[0].active={id:'replacement-run',started:null};QuietScreenApp.apply(state)}`)
  await submit();result=await current()
  assert.equal(result.active.id,'replacement-run');assert.equal(result.history.length,2)
  assert.match(await run("document.querySelector('#viewing-message').textContent"),/changed/)
  done()
 }catch(error){done(error)}
}))
await import('../desktop/main.mjs').catch(done)
