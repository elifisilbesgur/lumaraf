'use strict';
/* LumaRaf · veri modeli. S'yi değiştiren her işlem buradadır (SPEC bölüm 11). */

const SCHEMA = 1;

function freshRoom(key){
  const slots={};
  for(const slot of ROOMS[key].slots) slots[slot]=DEFAULT_ITEM[SLOT_TYPE[slot]];
  return { slots, lightOn:true, mix:{...DEFAULT_MIX[key]} };
}
function freshState(){
  const s={
    schema:SCHEMA, createdAt:nowISO(), deviceId:uid('d'),
    books:{}, reading:[], media:{}, watch:[],
    ledger:[], owned:[],
    rooms:Object.fromEntries(ROOM_ORDER.map(k=>[k,freshRoom(k)])),
    lastRoom:'reading',
    companion:{itemId:'cat_tabby',name:'Mırnav'},
    session:null,
    prefs:{ soundOn:true, weather:'rain', sky:'night', animations:true, shelfSort:'date', intro:false, lastBackupAt:null }
  };
  award(s,'welcome',ECONOMY.welcome,'welcome');
  return s;
}

/* R-VER-03: normalize asla jeton veya eşya üretmez; yalnızca biçimi düzeltir. */
function normalize(raw){
  const s=raw&&typeof raw==='object'?raw:{};
  const out=freshState(); out.ledger=[]; // hoş geldin hediyesi yalnızca gerçekten yeni kayıtta verilir
  out.schema=SCHEMA;
  out.createdAt=s.createdAt||out.createdAt; out.deviceId=s.deviceId||out.deviceId;
  out.books=s.books&&typeof s.books==='object'?s.books:{};
  out.reading=Array.isArray(s.reading)?s.reading.filter(r=>r&&out.books[r.bookId]):[];
  out.media=s.media&&typeof s.media==='object'?s.media:{};
  out.watch=Array.isArray(s.watch)?s.watch.filter(w=>w&&out.media[w.mediaId]):[];
  // defter: refKey tekilleştirme
  const seen=new Set(); out.ledger=[];
  for(const tx of Array.isArray(s.ledger)?s.ledger:[]){
    if(!tx||typeof tx.amount!=='number'||!tx.refKey||seen.has(tx.refKey)) continue;
    seen.add(tx.refKey); out.ledger.push(tx);
  }
  // 0.1 → 0.2: 'book:<kimlik>:…' ödül anahtarları kitabın adına/yazarına bağlı yeni biçime çevrilir.
  // Böylece 0.1'de ödüllenmiş bir kitap silinip yeniden eklense de ödül tekrarlanmaz.
  for(const tx of out.ledger){
    const m=/^book:(.+):(read_base|page_bonus)$/.exec(tx.refKey), book=m&&out.books[m[1]];
    if(!book) continue;
    const key='read:'+bookKey(book)+':'+(m[2]==='read_base'?'base':'page');
    if(!seen.has(key)){ seen.delete(tx.refKey); tx.refKey=key; seen.add(key); }
  }
  for(const tx of out.ledger.slice()){
    const m=/^read:(.+):base$/.exec(tx.refKey);
    if(m&&!seen.has('read:'+m[1]+':page')){ const k='read:'+m[1]+':page'; out.ledger.push({id:uid('t'),at:tx.at,amount:0,reason:'page_bonus',refKey:k}); seen.add(k); }
  }
  out.owned=(Array.isArray(s.owned)?s.owned:[]).filter(o=>o&&ITEM[o.itemId]&&ITEM[o.itemId].price>0);
  for(const key of ROOM_ORDER){
    const r=(s.rooms&&s.rooms[key])||{};
    const room=freshRoom(key);
    for(const slot of ROOMS[key].slots){
      const id=r.slots&&r.slots[slot];
      if(id&&ITEM[id]&&ITEM[id].type===SLOT_TYPE[slot]&&(ITEM[id].price===0||out.owned.some(o=>o.itemId===id))) room.slots[slot]=id;
    }
    room.lightOn=r.lightOn!==false;
    if(r.mix) room.mix={...room.mix,...r.mix};
    out.rooms[key]=room;
  }
  // tek kopya: aynı eşya iki yuvadaysa ilki kalır
  const used=new Set();
  for(const key of ROOM_ORDER) for(const slot of ROOMS[key].slots){
    const id=out.rooms[key].slots[slot], it=ITEM[id];
    if(it.price===0||it.multi) continue;
    if(used.has(id)) out.rooms[key].slots[slot]=DEFAULT_ITEM[it.type]; else used.add(id);
  }
  out.lastRoom=ROOMS[s.lastRoom]?s.lastRoom:'reading';
  const c=s.companion||{};
  out.companion={itemId:(ITEM[c.itemId]&&(ITEM[c.itemId].price===0||out.owned.some(o=>o.itemId===c.itemId)))?c.itemId:'cat_tabby',name:String(c.name||'Mırnav').slice(0,24)};
  out.prefs={...out.prefs,...(s.prefs||{})};
  // Okuma notları: biçim düzeltilir, uzunluklar sınırlanır.
  for(const r of out.reading){
    if(r.note!=null) r.note=String(r.note).slice(0,NOTE_MAX);
    r.quotes=(Array.isArray(r.quotes)?r.quotes:[]).filter(q=>q&&q.text).slice(0,200).map(q=>({id:String(q.id||uid('q')),text:String(q.text).slice(0,QUOTE_MAX),page:Number(q.page)>0?Math.round(Number(q.page)):null,at:q.at||out.createdAt}));
    r.sessions=(Array.isArray(r.sessions)?r.sessions:[]).filter(x=>x&&Number(x.minutes)>0).map(x=>({at:x.at,minutes:clamp(Math.round(Number(x.minutes)),1,SESSION_MAX)}));
    if(r.page!=null) r.page=Number(r.page)>0?Math.round(Number(r.page)):null;
  }
  const ss=s.session;
  out.session=ss&&out.reading.some(r=>r.id===ss.entryId)&&!isNaN(Date.parse(ss.startedAt))?{entryId:ss.entryId,startedAt:ss.startedAt}:null;
  return out;
}

/* ---------- Jeton defteri (R-EKO-01/02) ---------- */
function balance(s=S){ return s.ledger.reduce((t,x)=>t+x.amount,0); }
function hasRef(refKey,s=S){ return s.ledger.some(x=>x.refKey===refKey); }
function award(s,reason,amount,refKey){
  if(!amount||s.ledger.some(x=>x.refKey===refKey)) return 0;
  s.ledger.push({id:uid('t'),at:nowISO(),amount,reason,refKey});
  return amount;
}

/* ---------- Kitaplar ---------- */
function pageBonus(pages){ return Math.min(ECONOMY.pageMax,Math.floor((Number(pages)||0)/100)*ECONOMY.pagePer100); }
function readReward(book){ return ECONOMY.interimRewards ? ECONOMY.readBase+pageBonus(book.pageCount) : 0; }
function spineColorFor(title,author){ return SPINE_COLORS[hash(norm(title)+'|'+norm(author))%SPINE_COLORS.length]; }
function findBookEntry(title,author){
  const k=norm(title)+'|'+norm(author);
  return S.reading.find(r=>{const b=S.books[r.bookId];return b&&norm(b.title)+'|'+norm(b.authors.join(', '))===k;});
}
function addBook({title,author,pages,status,color,isbn}){
  title=String(title||'').trim().slice(0,140); author=String(author||'').trim().slice(0,100);
  if(!title) throw new Error('Kitabın adını yaz.');
  const existing=findBookEntry(title,author);
  if(existing){
    if(existing.status==='read') throw new Error('Bu kitap zaten rafında.');
    return {entry:existing,existed:true};
  }
  const id=uid('b');
  const book={id,title,authors:author?[author]:[],pageCount:pages?clamp(Math.round(Number(pages)),1,5000):null,
    kind:'fiction',spineColor:color&&SPINE_COLORS.includes(color)?color:spineColorFor(title,author),source:'manual',createdAt:nowISO()};
  const isbnClean=String(isbn||'').toUpperCase().replace(/[^0-9X]/g,'');
  if(/^\d{9}[\dX]$|^\d{13}$/.test(isbnClean)){ book.isbn=isbnClean; book.source='search'; }
  S.books[id]=book;
  const entry={id:uid('r'),bookId:id,status:'planned',addedAt:nowISO(),readCount:0};
  S.reading.push(entry);
  if(status==='reading') entry.status='reading', entry.startedAt=nowISO();
  return {entry,existed:false};
}
function startReading(entry){ entry.status='reading'; entry.startedAt=entry.startedAt||nowISO(); }
function planAgain(entry){ entry.status='planned'; delete entry.startedAt; }
/* Ödül anahtarı kitabın kimliğine değil adına ve yazarına bağlıdır: kitap silinip yeniden
   eklendiğinde yeni bir kimlik alır ama aynı anahtara düşer, böylece ödül bir kez verilir.
   0.1 sürümünün 'book:<id>:…' anahtarları da tanınır. */
const bookKey=book=>norm(book.title)+'|'+norm((book.authors||[]).join(', '));
const rewardKeys=(book,part)=>['read:'+bookKey(book)+':'+part,'book:'+book.id+':'+(part==='base'?'read_base':'page_bonus')];
const bookRewarded=(book,s=S)=>rewardKeys(book,'base').some(k=>hasRef(k,s));
/* Okudum → rafa. */
function finishBook(entry){
  const book=S.books[entry.bookId];
  entry.status='read'; entry.finishedAt=nowISO(); entry.readCount=(entry.readCount||0)+1;
  entry.verification={method:'self',at:nowISO()};
  if(!ECONOMY.interimRewards||bookRewarded(book)) return noteReward(entry);
  const [baseKey]=rewardKeys(book,'base'), [pageKey]=rewardKeys(book,'page');
  let gained=award(S,'read_base',ECONOMY.readBase,baseKey);
  // Sayfa bonusu 0 olsa bile deftere yazılır; sonradan sayfa sayısıyla yeniden ekleyip bonus almak mümkün olmaz.
  const pb=pageBonus(book.pageCount);
  if(!hasRef(pageKey)){ S.ledger.push({id:uid('t'),at:nowISO(),amount:pb,reason:'page_bonus',refKey:pageKey}); gained+=pb; }
  return gained+noteReward(entry);
}

/* ---------- Not, alıntı, sayfa, okuma seansı ---------- */
const NOTE_MAX=1000, QUOTE_MAX=500, SESSION_MAX=600;
const noteKey=book=>'note:'+bookKey(book);
const noteRewarded=(book,s=S)=>hasRef(noteKey(book),s);
const deservesNoteBonus=entry=>String(entry.note||'').trim().length>=ECONOMY.noteMin||(entry.quotes||[]).some(q=>String(q.text).trim().length>=ECONOMY.quoteMin);
/* Bonus yalnızca raftaki (okunmuş) kitaba ve kitap başına bir kez verilir. */
function noteReward(entry){
  if(entry.status!=='read'||!deservesNoteBonus(entry)) return 0;
  return award(S,'note_bonus',ECONOMY.noteBonus,noteKey(S.books[entry.bookId]));
}
function setNote(entry,text){
  entry.note=String(text||'').trim().slice(0,NOTE_MAX)||null;
  return noteReward(entry);
}
function addQuote(entry,text,page){
  text=String(text||'').trim().slice(0,QUOTE_MAX);
  if(!text) throw new Error('Alıntıyı yaz.');
  entry.quotes=entry.quotes||[];
  if(entry.quotes.length>=200) throw new Error('Bu kitap için alıntı defteri doldu.');
  const book=S.books[entry.bookId];
  const p=Math.round(Number(page));
  entry.quotes.push({id:uid('q'),text,page:p>0&&(!book.pageCount||p<=book.pageCount)?p:null,at:nowISO()});
  return noteReward(entry);
}
function removeQuote(entry,id){ entry.quotes=(entry.quotes||[]).filter(q=>q.id!==id); }
function setPage(entry,page){
  const book=S.books[entry.bookId];
  const p=Math.round(Number(String(page).replace(/\D/g,'')));
  if(!(p>0)){ entry.page=null; return; }
  entry.page=Math.min(p,book.pageCount||5000);
}
const progress=entry=>{ const b=S.books[entry.bookId]; return b&&b.pageCount&&entry.page?clamp(entry.page/b.pageCount,0,1):null; };
const minutesRead=entry=>(entry.sessions||[]).reduce((t,x)=>t+x.minutes,0);
function startSession(entry,now=Date.now()){
  if(S.session) throw new Error('Zaten bir okuma seansı açık.');
  if(entry.status==='planned') startReading(entry);
  if(entry.status!=='reading') throw new Error('Rafındaki bir kitap için seans açılmaz.');
  S.session={entryId:entry.id,startedAt:new Date(now).toISOString()};
  return S.session;
}
/* Seans biter: süre (dakika) kitaba yazılır, istenirse kalınan sayfa güncellenir. Seans jeton vermez. */
function endSession({page}={},now=Date.now()){
  const ss=S.session; if(!ss) return null;
  S.session=null;
  const entry=S.reading.find(r=>r.id===ss.entryId); if(!entry) return null;
  const minutes=clamp(Math.round((now-Date.parse(ss.startedAt))/60000),0,SESSION_MAX);
  entry.sessions=entry.sessions||[];
  if(minutes>=1) entry.sessions.push({at:ss.startedAt,minutes});
  if(page!=null&&String(page).trim()!=='') setPage(entry,page);
  return {entry,minutes};
}
const sessionEntry=()=>S.session?S.reading.find(r=>r.id===S.session.entryId)||null:null;
const allQuotes=()=>S.reading.flatMap(r=>(r.quotes||[]).map(q=>({...q,entryId:r.id,book:S.books[r.bookId]}))).filter(q=>q.book).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
function removeBook(entry){
  if(S.session&&S.session.entryId===entry.id) S.session=null;
  S.reading=S.reading.filter(r=>r!==entry);
  delete S.books[entry.bookId]; // R-EKO-03: kazanılan jeton defterde kalır
}
function readBooks(){
  const list=S.reading.filter(r=>r.status==='read');
  const by=S.prefs.shelfSort;
  const B=r=>S.books[r.bookId];
  if(by==='author') list.sort((a,b)=>(B(a).authors[0]||'').localeCompare(B(b).authors[0]||'','tr'));
  else if(by==='color') list.sort((a,b)=>SPINE_COLORS.indexOf(B(a).spineColor)-SPINE_COLORS.indexOf(B(b).spineColor));
  else if(by==='title') list.sort((a,b)=>B(a).title.localeCompare(B(b).title,'tr'));
  else list.sort((a,b)=>String(a.finishedAt).localeCompare(String(b.finishedAt)));
  return list;
}
const plannedBooks=()=>S.reading.filter(r=>r.status==='planned').sort((a,b)=>String(a.addedAt).localeCompare(String(b.addedAt)));
const readingBooks=()=>S.reading.filter(r=>r.status==='reading').sort((a,b)=>String(b.startedAt).localeCompare(String(a.startedAt)));
const readThisYear=()=>{const y=new Date().getFullYear();return S.reading.filter(r=>r.status==='read'&&r.finishedAt&&new Date(r.finishedAt).getFullYear()===y).length;};
/* R-KIT-01..04: deterministik sırt */
function spineFor(book){
  const h=hash(norm(book.title)+'|'+norm((book.authors||[]).join(',')));
  const w=book.pageCount?clamp(Math.round(book.pageCount/60),3,10):5;
  return {w,hClass:h%3,band:(h>>4)%3,color:book.spineColor||SPINE_COLORS[(h>>3)%SPINE_COLORS.length]};
}

/* ---------- Film & dizi ---------- */
function addMedia({title,kind,year,seasons,status}){
  title=String(title||'').trim().slice(0,140);
  if(!title) throw new Error('Yapımın adını yaz.');
  kind=kind==='series'?'series':'movie';
  const k=norm(title)+'|'+kind;
  const ex=S.watch.find(w=>{const m=S.media[w.mediaId];return m&&norm(m.title)+'|'+m.kind===k;});
  if(ex) throw new Error(ex.status==='watched'?'Bu yapım zaten rafında.':'Bu yapım zaten listende.');
  const id=uid('m');
  const n=kind==='series'?clamp(Math.round(Number(seasons)||1),1,30):null;
  S.media[id]={id,kind,title,year:year?clamp(Math.round(Number(year)),1888,2100):null,seasons:n,spineColor:spineColorFor(title,kind),createdAt:nowISO()};
  const entry={id:uid('w'),mediaId:id,status:status==='watched'?'watched':status==='watching'?'watching':'planned',addedAt:nowISO()};
  if(entry.status==='watched'){entry.watchedAt=nowISO(); if(n) entry.seasonsWatched=Array.from({length:n},(_,i)=>i+1);}
  else entry.seasonsWatched=[];
  S.watch.push(entry);
  return entry;
}
function setWatch(entry,status){
  if(status==='watching'){ for(const w of S.watch) if(w.status==='watching'&&w!==entry) w.status='planned'; }
  entry.status=status;
  const m=S.media[entry.mediaId];
  if(status==='watched'){ entry.watchedAt=nowISO(); if(m.seasons&&!(entry.seasonsWatched||[]).length) entry.seasonsWatched=Array.from({length:m.seasons},(_,i)=>i+1); }
}
function removeMedia(entry){ S.watch=S.watch.filter(w=>w!==entry); delete S.media[entry.mediaId]; }
const watchedList=()=>S.watch.filter(w=>w.status==='watched').sort((a,b)=>String(a.watchedAt).localeCompare(String(b.watchedAt)));
const plannedMedia=()=>S.watch.filter(w=>w.status!=='watched').sort((a,b)=>String(a.addedAt).localeCompare(String(b.addedAt)));
const watchingNow=()=>S.watch.find(w=>w.status==='watching');

/* ---------- Mağaza, sahiplik, yerleştirme (R-EV-10..13, R-EKO-04) ---------- */
const owns=id=>ITEM[id]&&(ITEM[id].price===0||S.owned.some(o=>o.itemId===id));
function buy(id){
  const it=ITEM[id]; if(!it) throw new Error('Ürün bulunamadı.');
  if(owns(id)) return false;
  if(balance()<it.price) throw new Error('Jetonun yetmiyor.');
  const tx={id:uid('t'),at:nowISO(),amount:-it.price,reason:'purchase',refKey:'buy:'+id};
  if(hasRef(tx.refKey)) throw new Error('Bu ürün zaten satın alınmış görünüyor.');
  S.ledger.push(tx); S.owned.push({itemId:id,at:tx.at,txId:tx.id});
  return true;
}
function whereIs(id){
  const out=[];
  for(const key of ROOM_ORDER) for(const slot of ROOMS[key].slots) if(S.rooms[key].slots[slot]===id) out.push({room:key,slot});
  return out;
}
function slotsFor(type){
  const out=[];
  for(const key of ROOM_ORDER) for(const slot of ROOMS[key].slots) if(SLOT_TYPE[slot]===type) out.push({room:key,slot});
  return out;
}
function place(id,room,slot){
  const it=ITEM[id];
  if(!it||SLOT_TYPE[slot]!==it.type) throw new Error('Bu eşya oraya uymuyor.');
  if(!owns(id)) throw new Error('Önce satın almalısın.');
  if(it.price>0&&!it.multi) for(const w of whereIs(id)) S.rooms[w.room].slots[w.slot]=DEFAULT_ITEM[it.type];
  S.rooms[room].slots[slot]=id;
}
function itemIn(room,slot){
  if(UI.preview&&UI.preview.room===room&&UI.preview.slot===slot) return ITEM[UI.preview.itemId];
  return ITEM[S.rooms[room].slots[slot]];
}
function setCompanion(id){ if(!owns(id)) throw new Error('Önce satın almalısın.'); S.companion.itemId=id; }

/* ---------- Yedekleme ---------- */
const BACKUP_FORMAT=1;
function backupSummary(s){
  const reading=Array.isArray(s.reading)?s.reading:[], watch=Array.isArray(s.watch)?s.watch:[];
  return {books:reading.filter(r=>r&&r.status==='read').length, planned:reading.filter(r=>r&&r.status!=='read').length,
    media:watch.length, coins:Array.isArray(s.ledger)?s.ledger.reduce((t,x)=>t+(x&&typeof x.amount==='number'?x.amount:0),0):0};
}
/* Dışa aktarılan dosya: kayıt + küçük bir özet. Dosya adı tarihli. */
function exportBackup(s=S){
  const at=nowISO();
  const data={app:'lumaraf',format:BACKUP_FORMAT,build:BUILD,exportedAt:at,summary:backupSummary(s),state:JSON.parse(JSON.stringify(s))};
  const d=new Date(), day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  return {text:JSON.stringify(data,null,1),filename:'LumaRaf-yedek-'+day+'.json',summary:data.summary};
}
/* Yedek dosyasını okur ve doğrular. Telefondaki state.json da doğrudan kabul edilir.
   normalize sayesinde dosya elle bozulmuş olsa bile jeton ya da eşya üretilemez. */
function parseBackup(text){
  let data;
  try{ data=JSON.parse(String(text||'')); }catch{ throw new Error('Bu dosya bir LumaRaf yedeği değil (okunamadı).'); }
  const raw=data&&data.app==='lumaraf'&&data.state?data.state:data;
  if(!raw||typeof raw!=='object'||typeof raw.schema!=='number'||!raw.books||typeof raw.books!=='object'||!Array.isArray(raw.reading)||!Array.isArray(raw.ledger))
    throw new Error('Bu dosya bir LumaRaf yedeği değil.');
  if(raw.schema>SCHEMA) throw new Error('Bu yedek daha yeni bir LumaRaf sürümüyle alınmış. Önce uygulamayı güncelle.');
  const state=normalize(raw);
  return {state,summary:backupSummary(state),exportedAt:data.exportedAt||null};
}
/* 5 kitaptan sonra, 30 günden uzun süredir yedek alınmadıysa evde küçük bir hatırlatma çıkar. */
function backupDue(s=S,now=Date.now()){
  if(s.reading.filter(r=>r.status==='read').length<5) return false;
  const last=s.prefs.lastBackupAt?Date.parse(s.prefs.lastBackupAt):0;
  return !last||now-last>30*24*3600*1000;
}
