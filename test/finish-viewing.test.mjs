import test from 'node:test'
import assert from 'node:assert/strict'
import {start,saveViewing,recordEpisodeViewing,completeSeriesEpisodes,ambiguousEpisodeLogs,status,validLibrary} from '../library.mjs'
import '../sync/sync-core.js'
const S=globalThis.QuietScreenSync
const base=()=>({id:'show',title:'2 Broke Girls',format:'TV series',year:'2011',imdb:'',episodic:true,
  active:null,history:[],episodes:[],seasons:[24,24,24,22,22,22].map((count,i)=>({season:i+1,count}))})
const viewing=(id,started=null,finished=null)=>({id,started,finished})
const log=(id,season,episode,run,date=null)=>({id,season,episode,run,date,name:'Logged episode'})
function thirdRun(){
  let title=saveViewing(base(),'past',viewing('first'))
  title=saveViewing(start(title,null,'second-run'),'finish',viewing('second'))
  return start(title,'2026-01-01','third-run')
}
const finish=(title,options)=>saveViewing(title,'finish',viewing('submit','2026-01-01','2026-06-01'),undefined,options)
const coordinate=episode=>episode.season+':'+episode.episode
const total=title=>title.seasons.reduce((n,s)=>n+s.count,0)

test('third viewing fills gaps after season four and keeps exactly three watches per episode',()=>{
  let title=thirdRun()
  const previous=structuredClone(title)
  for(const {season,count} of title.seasons.filter(s=>s.season<=4))for(let episode=1;episode<=count;episode++) {
    title=recordEpisodeViewing(title,log('third-'+season+'-'+episode,season,episode,null,'2026-02-01'))
  }
  const manual=title.episodes.filter(e=>e.run==='third-run')
  const result=finish(title)
  assert.equal(status(result),'Watched')
  assert.equal(result.history.length,3)
  assert.equal(result.episodes.length,total(result)*3)
  assert.deepEqual(result.history.slice(0,2),previous.history)
  assert.deepEqual(result.episodes.slice(0,previous.episodes.length),previous.episodes)
  for(const episode of manual)assert.deepEqual(result.episodes.find(e=>e.id===episode.id),episode)
  const counts=new Map()
  for(const episode of result.episodes)counts.set(coordinate(episode),(counts.get(coordinate(episode))??0)+1)
  assert.ok([...counts.values()].every(count=>count===3))
  assert.ok(result.episodes.filter(e=>e.run==='third-run'&&e.inferred).every(e=>e.date==='2026-06-01'))
  assert.ok(validLibrary([result]))
})

test('gaps anywhere in the current run are filled without borrowing other runs or relying on dates',()=>{
  const title=thirdRun()
  title.episodes.push(log('later',5,1,'third-run','2020-01-01'),log('early',1,1,'third-run',null),log('cancelled',6,1,'abandoned-run','2026-05-01'))
  const result=finish(title)
  assert.equal(result.episodes.filter(e=>e.run==='third-run').length,total(title))
  assert.equal(result.episodes.filter(e=>e.run==='third-run'&&e.season===6&&e.episode===1).length,1)
  assert.deepEqual(result.episodes.find(e=>e.id==='cancelled'),title.episodes.at(-1))
  assert.equal(result.episodes.find(e=>e.id==='later').date,'2020-01-01')
  assert.equal(result.episodes.find(e=>e.id==='early').date,null)
})

test('explicit individual repeats are preserved but do not cause inferred repeats',()=>{
  const title=thirdRun()
  title.episodes.push(log('repeat-a',1,1,'third-run'),log('repeat-b',1,1,'third-run'))
  const result=finish(title)
  assert.equal(result.episodes.filter(e=>e.run==='third-run').length,total(title)+1)
  assert.equal(result.episodes.filter(e=>e.run==='third-run'&&coordinate(e)==='1:1').length,2)
})

test('repeat submits, reload and normalization are idempotent and a stale dialog cannot finish a fourth run',()=>{
  const result=finish(thirdRun(),{expectedRun:'third-run'})
  assert.equal(finish(result,{expectedRun:'third-run'}),result)
  assert.equal(finish(result),result)
  assert.deepEqual(completeSeriesEpisodes(JSON.parse(JSON.stringify(result))),result)
  const fourth=start(result,null,'fourth-run')
  assert.throws(()=>finish(fourth,{expectedRun:'third-run'}),/changed/)
  assert.equal(fourth.history.length,3)
  const cancelled={...thirdRun(),active:null}
  assert.throws(()=>finish(cancelled,{expectedRun:'third-run'}),/changed/)
})

test('unassigned legacy logs require review and only selected logs are assigned to the current run',()=>{
  const title=thirdRun()
  title.episodes.push(log('current-legacy',1,1,null),log('older-legacy',2,1,null))
  assert.deepEqual(ambiguousEpisodeLogs(title).map(e=>e.id),['current-legacy','older-legacy'])
  assert.throws(()=>finish(title),/Review/)
  assert.throws(()=>finish(title,{assignEpisodes:['not-a-log']}),/changed/)
  const result=finish(title,{assignEpisodes:['current-legacy']})
  assert.equal(result.episodes.filter(e=>e.run==='third-run').length,total(title))
  assert.equal(result.episodes.find(e=>e.id==='current-legacy').run,'third-run')
  assert.deepEqual(result.episodes.find(e=>e.id==='older-legacy'),title.episodes.at(-1))
  const none=finish(title,{assignEpisodes:[]})
  assert.equal(none.episodes.find(e=>e.id==='current-legacy').run,null)
})

test('legacy active viewing without an ID requires review of unmatched runs and protects completed runs',()=>{
  const title=thirdRun()
  title.active={started:null}
  title.episodes.push(log('legacy-current',1,1,'unmatched-run'),log('legacy-old',1,2,null))
  assert.deepEqual(ambiguousEpisodeLogs(title).map(e=>e.id),['legacy-current','legacy-old'])
  assert.throws(()=>finish(title),/Review/)
  const result=finish(title,{assignEpisodes:['legacy-current']})
  assert.equal(result.episodes.find(e=>e.id==='legacy-current').run,result.history.at(-1).run)
  assert.deepEqual(result.episodes.slice(0,title.episodes.length-2),title.episodes.slice(0,-2))
  assert.ok(validLibrary([result]))
})

test('normalizing an active legacy rewatch does not consume its unassigned logs as an old completion',()=>{
  const title={...base(),active:{id:'third',started:null},history:[viewing('old')],episodes:[log('unassigned',1,1,null)]}
  const normalized=completeSeriesEpisodes(title)
  assert.ok(normalized.episodes.some(e=>e.completion==='old'&&coordinate(e)==='1:1'))
  assert.deepEqual(ambiguousEpisodeLogs(normalized).map(e=>e.id),['unassigned'])
})

test('undated first completion preserves explicit dates and fills gaps without forcing dates',()=>{
  let title=start(base(),null,'first-run')
  title=recordEpisodeViewing(title,log('manual',1,1,null,'2020-01-01'))
  const result=saveViewing(title,'finish',viewing('first',null,null))
  assert.equal(result.episodes.filter(e=>e.inferred&&e.date!==null).length,0)
  assert.equal(result.episodes.find(e=>e.id==='manual').date,'2020-01-01')
  assert.equal(result.episodes.length,total(title))
})

test('unknown counts can be supplied later and fill only the completed run; later seasons stay unwatched',()=>{
  const title={...thirdRun(),seasons:[]}
  title.episodes.push(log('manual',1,1,'third-run'))
  const done=finish(title)
  assert.equal(done.active,null)
  assert.equal(done.episodes.filter(e=>e.run==='third-run').length,1)
  const filled=completeSeriesEpisodes({...done,seasons:base().seasons})
  assert.equal(filled.episodes.filter(e=>e.run==='third-run').length,total(filled))
  assert.deepEqual(completeSeriesEpisodes({...filled,seasons:[...filled.seasons,{season:7,count:2}]}).episodes,filled.episodes)
})

test('concurrent finishes of one run converge to one completion with no duplicate inferred episodes',()=>{
  const title=thirdRun()
  title.episodes.push(log('partial',1,1,'third-run'))
  const state=S.update(S.empty(),{library:[title]},'initial')
  const a=S.update(state,{library:[finish(title)]},'device-a')
  const b=S.update(state,{library:[saveViewing(title,'finish',viewing('different-submit','2026-01-01','2026-06-01'))]},'device-b')
  const merged=completeSeriesEpisodes(S.project(S.merge(a,b)).library[0])
  assert.equal(merged.history.length,3)
  assert.equal(merged.episodes.filter(e=>e.run==='third-run').length,total(title))
  assert.ok(validLibrary([merged]))
})

test('manual logs arriving from an offline device replace inferred gaps for the same run only',()=>{
  const title=thirdRun(),initial=S.update(S.empty(),{library:[title]},'initial')
  const done=finish(title)
  const left=S.update(initial,{library:[done]},'finished')
  const manual=log('offline-manual',2,2,'third-run','2026-03-01')
  const right=S.update(initial,{library:[{...title,episodes:[...title.episodes,manual]}]},'offline')
  const merged=completeSeriesEpisodes(S.project(S.merge(left,right)).library[0])
  assert.equal(merged.episodes.filter(e=>e.run==='third-run').length,total(title))
  assert.deepEqual(merged.episodes.find(e=>e.id===manual.id),manual)
  assert.deepEqual(new Map(merged.episodes.filter(e=>e.run!=='third-run').map(e=>[e.id,e])),new Map(title.episodes.map(e=>[e.id,e])))
  assert.deepEqual(completeSeriesEpisodes(merged),merged)
})

test('many sparse and out-of-order partial runs always produce exactly one completed current sequence',()=>{
  for(let seed=0;seed<24;seed++) {
    const title=thirdRun(),original=structuredClone(title)
    let n=0
    for(const {season,count} of title.seasons)for(let episode=1;episode<=count;episode++) {
      if((n++*17+seed*7)%11<seed%12)title.episodes.unshift(log('sparse-'+season+'-'+episode,season,episode,'third-run',null))
    }
    const result=finish(title)
    const current=result.episodes.filter(e=>e.run==='third-run')
    assert.equal(current.length,total(title),'seed '+seed)
    assert.equal(new Set(current.map(coordinate)).size,total(title),'unique coordinates, seed '+seed)
    for(const old of original.episodes)assert.deepEqual(result.episodes.find(e=>e.id===old.id),old)
    assert.deepEqual(completeSeriesEpisodes(result),result)
  }
})

test('finishing an already-recorded run reconciles it instead of appending another completion',()=>{
  const done=finish(thirdRun())
  const conflicted={...done,active:{id:'third-run',started:null}}
  const result=finish(conflicted)
  assert.equal(result.active,null)
  assert.equal(result.history.length,3)
  assert.deepEqual(result.episodes,done.episodes)
})

test('logging the final episode and Finish watching on separate devices merge into the same completed run',()=>{
  const title={...thirdRun(),seasons:[{season:1,count:2}]}
  title.episodes.push(log('third-pilot',1,1,'third-run','2026-01-01'))
  const initial=S.update(S.empty(),{library:[title]},'initial')
  const auto=recordEpisodeViewing(title,log('third-finale',1,2,'third-run','2026-06-01'))
  const manual=finish(title)
  const merged=completeSeriesEpisodes(S.project(S.merge(
    S.update(initial,{library:[auto]},'automatic'),S.update(initial,{library:[manual]},'manual'))).library[0])
  assert.equal(merged.history.length,3)
  assert.equal(merged.episodes.filter(e=>e.run==='third-run').length,2)
  assert.equal(merged.episodes.find(e=>e.id==='third-finale').date,'2026-06-01')
  assert.equal(status(merged),'Watched')
})

test('two reviewed finishes of the same legacy run use the same completion identity',()=>{
  const title=thirdRun()
  title.active={started:null}
  title.episodes.push(log('legacy',1,1,null))
  const left=finish(title,{assignEpisodes:['legacy']})
  const right=saveViewing(structuredClone(title),'finish',viewing('other-submit','2026-01-01','2026-06-01'),undefined,{assignEpisodes:['legacy']})
  assert.deepEqual(left,right)
})

test('stable completion IDs preserve viewing sequence after backup and sync, including legacy histories',()=>{
  let title=thirdRun()
  // Simulate pre-update viewings with timestamp IDs and no explicit sequence.
  title.history=title.history.map((view,i)=>{const {sequence,...legacy}=view;return {...legacy,id:'view-2026010'+i}})
  const done=finish(title)
  const synced=S.project(S.update(S.empty(),{library:[JSON.parse(JSON.stringify(done))]},'device')).library[0]
  assert.equal(synced.history.at(-1).run,'third-run')
  const next=saveViewing(start(synced,null,'fourth-run'),'finish',viewing('fourth'))
  const roundTrip=S.project(S.update(S.empty(),{library:[next]},'other')).library[0]
  assert.deepEqual(roundTrip.history.slice(-2).map(view=>view.run),['third-run','fourth-run'])
  assert.ok(validLibrary([roundTrip]))
  assert.equal(validLibrary([{...roundTrip,history:[{...roundTrip.history[0],sequence:-1}]}]),false)
})
