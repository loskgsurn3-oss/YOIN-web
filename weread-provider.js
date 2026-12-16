import {brief,shelfRows,changes,normalize,syncDue} from './weread-core.js';

// Deliberately disconnected. Tests inject isolated storage and directory adapters.
// A production adapter must bind the owner to verified auth and lock writes server-side.
export default null;
export function createProvider(adapter,clock=()=>Math.floor(Date.now()/1000)){
 const running=new Set();
 return async(action,args,owner)=>{
  if(!owner||running.has(owner))throw Error('busy');
  running.add(owner);
  try{
   const state=await adapter.load(owner);
   if(state.owner!==owner)throw Error('account');
   if(action==='load')return state;
   if(!state.connected)throw Error('offline');
   if(action==='disconnect')return await adapter.clear(owner);
   if(action==='toggle')return await adapter.save({...state,enabled:args.enabled===true});
   if(action==='decide'){
    const {bookId,action:choice,entryId,date}=args;
    if(!state.books.some(b=>b.bookId===bookId)||!['add','link','ignore','restore'].includes(choice))throw Error('choice');
    const decisions=state.decisions.filter(d=>d.bookId!==bookId);
    if(choice==='link'||choice==='add'){
     if(state.decisions.some(d=>d.bookId===bookId&&d.entryId))throw Error('unavailable');
     if(!entryId||decisions.some(d=>d.entryId===entryId))throw Error('duplicate');
     if(choice==='add'&&(!/^wr-[a-f0-9-]+$/.test(entryId)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
        new Date(date+'T00:00Z').toISOString().slice(0,10)!==date))throw Error('date');
    }
    if(choice!=='restore')decisions.push({bookId,action:choice,entryId,date});
    return await adapter.save({...state,decisions});
   }
   const time=clock();
   if(action!=='sync'||!syncDue(state,time,args.manual))throw Error('cooldown');
   const start=await adapter.save({...state,attempt:time});
   const shelf=await adapter.shelf(owner);
   const rows=shelfRows(shelf);
   const visible=new Set(rows.map(r=>r.bookId));
   const ignored=new Set(start.decisions.filter(d=>d.action==='ignore').map(d=>d.bookId));
   const books=new Map(start.books.filter(b=>visible.has(b.bookId)).map(b=>[b.bookId,b]));
   for(const row of rows)if(!books.has(row.bookId))books.set(row.bookId,brief(row));
   const chosen=new Set(start.decisions.filter(d=>d.entryId).map(d=>d.bookId));
   const changed=changes({books:rows.filter(x=>!ignored.has(x.bookId))},start.books,rows.length)
    .sort((a,b)=>Number(chosen.has(b.bookId))-Number(chosen.has(a.bookId))).slice(0,5);
   for(const row of changed){
    const id=row.bookId;
    const progress=await adapter.progress(owner,id);
    const info=await adapter.info(owner,id);
    const directory=progress?.book?.chapterUid!=null?await adapter.chapters(owner,id):{};
    books.set(id,normalize(row,progress,info,directory,time));
   }
   // Publish only a complete batch. An interrupted run leaves the prior snapshot intact.
   return await adapter.save({...start,books:[...books.values()],synced:time});
  }finally{running.delete(owner)}
 };
}
