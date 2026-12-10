'use strict';
// Veri modeli birim testleri: node tools/test-model.cjs  (ya da npm test)
// Arayüz dosyaları tarayıcı için yazıldığından küçük bir sahte pencere/belge ile yüklenir.
const fs=require('fs'),path=require('path'),vm=require('vm');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ui=path.resolve(__dirname,'ui');

function load(){
  const noop=()=>{};
  const fakeEl={addEventListener:noop,querySelector:()=>null,querySelectorAll:()=>[]};
  const store=new Map();
  const ctx={console,Date,Math,JSON,Promise,setTimeout,clearTimeout,Set,Map,Intl,
    performance:{now:()=>0},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
    document:{...fakeEl,getElementById:()=>null,createElement:()=>({getContext:()=>null})},
    requestAnimationFrame:noop,cancelAnimationFrame:noop};
  ctx.window=ctx; ctx.window.addEventListener=noop;
  vm.createContext(ctx);
  const src=['data.js','core.js','model.js','search.js'].map(f=>fs.readFileSync(path.join(ui,f),'utf8')).join('\n;\n');
  vm.runInContext(src+`
;globalThis.T={get S(){return S},set S(v){S=v},freshState,normalize,balance,addBook,finishBook,removeBook,startReading,
  addMedia,buy,place,owns,ITEM,ECONOMY,DEFAULT_ITEM,pageBonus,...(typeof bookRewarded==="function"?{bookRewarded}:{}),
  exportBackup,parseBackup,backupSummary,backupDue,BookSearch,
  setNote,addQuote,removeQuote,setPage,progress,minutesRead,startSession,endSession,sessionEntry,allQuotes};`,ctx,{filename:'lumaraf-model.js'});
  return ctx.T;
}
function fresh(){ const T=load(); T.S=T.freshState(); return T; }
const readBook=(T,o)=>{ const {entry}=T.addBook({status:'planned',...o}); return {entry,gained:T.finishBook(entry)}; };

test('yeni kayıt hoş geldin hediyesiyle başlar',()=>{
  const T=fresh();
  assert.equal(T.balance(),T.ECONOMY.welcome);
});

test('kitap bitirince taban ödül ve sayfa bonusu verilir',()=>{
  const T=fresh();
  const {gained}=readBook(T,{title:'Kürk Mantolu Madonna',author:'Sabahattin Ali',pages:160});
  assert.equal(gained,T.ECONOMY.readBase+10);
  assert.equal(T.balance(),T.ECONOMY.welcome+gained);
});

test('sayfa bonusu üst sınırı aşmaz',()=>{
  const T=fresh();
  assert.equal(T.pageBonus(5000),T.ECONOMY.pageMax);
  assert.equal(T.pageBonus(99),0);
  assert.equal(T.pageBonus(null),0);
});

test('aynı kitabı silip yeniden eklemek ikinci kez ödül vermez',()=>{
  const T=fresh();
  const first=readBook(T,{title:'Kürk Mantolu Madonna',author:'Sabahattin Ali',pages:160});
  const afterFirst=T.balance();
  T.removeBook(first.entry);
  assert.equal(T.balance(),afterFirst,'silmek jetonu geri almaz');
  const again=readBook(T,{title:'kürk mantolu  madonna',author:'SABAHATTİN ALİ',pages:4000});
  assert.equal(again.gained,0,'yeniden eklenen kitap ödül almamalı');
  assert.equal(T.balance(),afterFirst);
});

test('sayfa sayısı boş bırakılıp sonra doldurularak bonus kasılamaz',()=>{
  const T=fresh();
  const a=readBook(T,{title:'Saatleri Ayarlama Enstitüsü',author:'Ahmet Hamdi Tanpınar'});
  assert.equal(a.gained,T.ECONOMY.readBase);
  T.removeBook(a.entry);
  const b=readBook(T,{title:'Saatleri Ayarlama Enstitüsü',author:'Ahmet Hamdi Tanpınar',pages:400});
  assert.equal(b.gained,0);
});

test('aynı kitabı ikinci kez okumak (yeniden rafa koymak) ödül vermez',()=>{
  const T=fresh();
  const {entry}=readBook(T,{title:'Tutunamayanlar',author:'Oğuz Atay',pages:724});
  const bal=T.balance();
  T.startReading(entry);
  assert.equal(T.finishBook(entry),0);
  assert.equal(T.balance(),bal);
});

test('eski sürümün ödül anahtarıyla ödüllenmiş kitap yeniden ödül almaz',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Eski Kitap',author:'Yazar',status:'planned'});
  const book=T.S.books[entry.bookId];
  T.S.ledger.push({id:'t1',at:'2026-01-01',amount:50,reason:'read_base',refKey:'book:'+book.id+':read_base'});
  assert.equal(T.bookRewarded(book),true);
  assert.equal(T.finishBook(entry),0);
});

test('farklı yazarların aynı adlı kitapları ayrı ödüllenir',()=>{
  const T=fresh();
  assert.ok(readBook(T,{title:'Dönüşüm',author:'Franz Kafka',pages:100}).gained>0);
  assert.ok(readBook(T,{title:'Dönüşüm',author:'Başka Yazar',pages:100}).gained>0);
});

test('aynı kitap zaten raftaysa tekrar eklenemez',()=>{
  const T=fresh();
  readBook(T,{title:'Çalıkuşu',author:'Reşat Nuri Güntekin'});
  assert.throws(()=>T.addBook({title:'Çalıkuşu',author:'Reşat Nuri Güntekin'}),/zaten rafında/);
});

test('jeton yetmezse satın alma reddedilir, yeterse bir kez alınır',()=>{
  const T=fresh();
  assert.throws(()=>T.buy('sofa_cream'),/yetmiyor/);
  const bal=T.balance();
  assert.equal(T.buy('plant_cactus'),true);
  assert.equal(T.balance(),bal-T.ITEM.plant_cactus.price);
  assert.equal(T.buy('plant_cactus'),false,'ikinci kez satın alınmaz');
  assert.equal(T.balance(),bal-T.ITEM.plant_cactus.price);
});

test('tek kopyalık eşya başka yuvaya taşınınca eski yer başlangıç eşyasına döner',()=>{
  const T=fresh();
  T.buy('plant_cactus');
  T.place('plant_cactus','reading','plant');
  T.place('plant_cactus','tv','plant');
  assert.equal(T.S.rooms.tv.slots.plant,'plant_cactus');
  assert.equal(T.S.rooms.reading.slots.plant,T.DEFAULT_ITEM.plant);
});

test('normalize jeton ya da eşya üretmez, tekrar eden defter kayıtlarını atar',()=>{
  const T=fresh();
  readBook(T,{title:'Kitap',author:'Yazar',pages:200});
  const raw=JSON.parse(JSON.stringify(T.S));
  raw.ledger.push({...raw.ledger[raw.ledger.length-1]});
  raw.owned.push({itemId:'sofa_cream',at:'x'});
  raw.rooms.reading.slots.sofa='sofa_navy';
  const n=T.normalize(raw);
  T.S=n;
  assert.equal(T.balance(),T.ECONOMY.welcome+T.ECONOMY.readBase+20);
  assert.equal(n.rooms.reading.slots.sofa,T.DEFAULT_ITEM.sofa,'satın alınmamış eşya yerleştirilemez');
});

test('normalize bozuk veriden çökmeden boş ev kurar',()=>{
  const T=fresh();
  for(const bad of [null,42,'x',{books:'x',reading:'y',ledger:{}}]){
    const n=T.normalize(bad);
    assert.equal(typeof n.books,'object');
    assert.ok(Array.isArray(n.reading));
    T.S=n; assert.equal(T.balance(),0,'normalize hediye jetonu vermez');
  }
});

test('film eklemek jeton vermez, aynı film iki kez eklenemez',()=>{
  const T=fresh();
  const bal=T.balance();
  T.addMedia({title:'Babam ve Oğlum',kind:'movie',status:'watched'});
  assert.equal(T.balance(),bal);
  assert.throws(()=>T.addMedia({title:'babam ve oğlum',kind:'movie'}),/zaten/);
});

test('yedek dışa aktarılıp geri yüklenince kitaplar ve jetonlar aynen döner',()=>{
  const T=fresh();
  readBook(T,{title:'Kitap A',author:'Yazar',pages:300});
  T.addBook({title:'Kitap B',author:'Yazar',status:'reading'});
  T.buy('plant_cactus'); T.place('plant_cactus','reading','plant');
  const b=T.exportBackup();
  assert.match(b.filename,/^LumaRaf-yedek-\d{4}-\d{2}-\d{2}\.json$/);
  const T2=fresh();
  const r=T2.parseBackup(b.text);
  T2.S=r.state;
  assert.equal(T2.balance(),T.balance());
  assert.equal(r.summary.books,1); assert.equal(r.summary.planned,1);
  assert.equal(T2.S.rooms.reading.slots.plant,'plant_cactus');
});

test('telefondaki state.json da yedek olarak kabul edilir',()=>{
  const T=fresh();
  readBook(T,{title:'Kitap',author:'Yazar'});
  const r=T.parseBackup(JSON.stringify(T.S));
  assert.equal(r.summary.books,1);
});

test('bozuk ya da yabancı dosyalar geri yüklenmez',()=>{
  const T=fresh();
  assert.throws(()=>T.parseBackup('merhaba'),/yedeği değil/);
  assert.throws(()=>T.parseBackup('{"a":1}'),/yedeği değil/);
  const future=JSON.parse(T.exportBackup().text); future.state.schema=99;
  assert.throws(()=>T.parseBackup(JSON.stringify(future)),/daha yeni/);
});

test('elle değiştirilmiş yedekle eşya bedavaya alınamaz',()=>{
  const T=fresh();
  const data=JSON.parse(T.exportBackup().text);
  data.state.rooms.reading.slots.sofa='sofa_cream';
  const r=T.parseBackup(JSON.stringify(data));
  assert.equal(r.state.rooms.reading.slots.sofa,T.DEFAULT_ITEM.sofa);
});

test('yedek hatırlatması 5 kitaptan sonra ve 30 günde bir çıkar',()=>{
  const T=fresh();
  for(let i=0;i<4;i++) readBook(T,{title:'K'+i,author:'Y'});
  assert.equal(T.backupDue(),false);
  readBook(T,{title:'K5',author:'Y'});
  assert.equal(T.backupDue(),true);
  T.S.prefs.lastBackupAt=new Date().toISOString();
  assert.equal(T.backupDue(),false);
  assert.equal(T.backupDue(T.S,Date.now()+31*24*3600*1000),true);
});

test('ISBN doğrulaması kontrol hanesine bakar',()=>{
  const {BookSearch:B}=fresh();
  assert.equal(B.isIsbn('978-0-306-40615-7'),true);
  assert.equal(B.isIsbn('9780306406157'),true);
  assert.equal(B.isIsbn('9780306406158'),false);
  assert.equal(B.isIsbn('0-306-40615-2'),true);
  assert.equal(B.isIsbn('Kürk Mantolu Madonna'),false);
});

test('Google Books ve Open Library yanıtları birleştirilir, aynı kitap bir kez çıkar',async()=>{
  const T=fresh(), B=T.BookSearch;
  const google={items:[
    {volumeInfo:{title:'Kürk Mantolu Madonna',authors:['Sabahattin Ali'],publishedDate:'2004-01-01',industryIdentifiers:[{type:'ISBN_10',identifier:'9750807182'},{type:'ISBN_13',identifier:'9780306406157'}]}},
    {volumeInfo:{title:'Kürk Mantolu Madonna',authors:['Sabahattin Ali'],pageCount:160}},
    {volumeInfo:{authors:['Adsız']}}]};
  const ol={docs:[{title:'Kurk Mantolu Madonna',author_name:['Sabahattin Ali'],number_of_pages_median:177,first_publish_year:1943}]};
  const seen=[];
  const res=await B.search('kürk mantolu',{fetchJson:async url=>{seen.push(url);return url.includes('googleapis')?google:ol;}});
  assert.equal(res.length,1);
  assert.equal(res[0].pages,160);
  assert.equal(res[0].isbn,'9780306406157');
  assert.equal(res[0].year,2004);
  assert.equal(seen.length,2,'Google 3ten az sonuç verince Open Library de sorulur');
});

test('ISBN araması isbn alanıyla yapılır; internet yoksa anlaşılır hata verir',async()=>{
  const B=fresh().BookSearch;
  const u=B.urls('978-0-306-40615-7');
  assert.match(u.google,/q=isbn%3A9780306406157$/);
  assert.match(u.openlibrary,/isbn=9780306406157/);
  await assert.rejects(B.search('kitap',{fetchJson:async()=>{throw new Error('ağ yok');}}),/İnternete ulaşılamadı/);
  await assert.rejects(B.search('k'),/en az iki harf/);
});

test('aramadan gelen ISBN kitaba kaydedilir',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',isbn:'978-0-306-40615-7'});
  assert.equal(T.S.books[entry.bookId].isbn,'9780306406157');
  const {entry:e2}=T.addBook({title:'Kitap 2',author:'Yazar',isbn:'yok'});
  assert.equal(T.S.books[e2.bookId].isbn,undefined);
});

test('bitirirken not ya da alıntı yazınca bir kez bonus verilir',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',pages:100,status:'reading'});
  T.addQuote(entry,'Kısa bir alıntı cümlesi',12);
  const gained=T.finishBook(entry);
  assert.equal(gained,T.ECONOMY.readBase+10+T.ECONOMY.noteBonus);
  assert.equal(T.addQuote(entry,'Bir alıntı daha, yine uzun'),0,'bonus ikinci kez verilmez');
  assert.equal(T.setNote(entry,'x'.repeat(80)),0);
});

test('çok kısa not bonus vermez; rafa koyduktan sonra yazılan uzun not verir',()=>{
  const T=fresh();
  const {entry}=readBook(T,{title:'Kitap',author:'Yazar'});
  assert.equal(T.setNote(entry,'güzeldi'),0);
  assert.equal(T.setNote(entry,'Karakterlerin iç dünyası çok iyi anlatılmış, sonu beni şaşırttı.'),T.ECONOMY.noteBonus);
});

test('okunmamış kitaba alıntı eklemek bonus vermez, kitap silinip eklenince bonus tekrarlanmaz',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',status:'reading'});
  assert.equal(T.addQuote(entry,'Okurken beğendiğim bir cümle'),0);
  assert.equal(T.finishBook(entry)>T.ECONOMY.readBase,true);
  T.removeBook(entry);
  const again=readBook(T,{title:'Kitap',author:'Yazar'});
  assert.equal(T.addQuote(again.entry,'Okurken beğendiğim bir cümle'),0);
});

test('alıntı sayfası kitabın sayfa sayısını aşamaz, boş alıntı eklenmez',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',pages:100,status:'reading'});
  T.addQuote(entry,'Bir cümle burada',500);
  assert.equal(entry.quotes[0].page,null);
  assert.throws(()=>T.addQuote(entry,'   '),/yaz/);
  T.removeQuote(entry,entry.quotes[0].id);
  assert.equal(entry.quotes.length,0);
});

test('okuma seansı süreyi ve kalınan sayfayı kaydeder, jeton vermez',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',pages:300});
  assert.equal(entry.status,'planned');
  const t0=Date.parse('2026-12-11T20:00:00Z');
  T.startSession(entry,t0);
  assert.equal(entry.status,'reading','planlanan kitapla seans açınca okumaya başlanır');
  assert.throws(()=>T.startSession(entry,t0),/Zaten/);
  const bal=T.balance();
  const r=T.endSession({page:'120'},t0+25*60000);
  assert.equal(r.minutes,25);
  assert.equal(T.minutesRead(entry),25);
  assert.equal(entry.page,120);
  assert.equal(T.progress(entry),0.4);
  assert.equal(T.balance(),bal);
  assert.equal(T.S.session,null);
});

test('bir dakikadan kısa seans kaydedilmez, aşırı uzun seans sınırlanır',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',status:'reading'});
  T.startSession(entry,0); T.endSession({},20000);
  assert.equal(entry.sessions.length,0);
  T.startSession(entry,0); T.endSession({},48*3600*1000);
  assert.equal(T.minutesRead(entry),600);
});

test('sayfa sayısı kitabın uzunluğunu aşamaz',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',pages:200,status:'reading'});
  T.setPage(entry,999); assert.equal(entry.page,200);
  T.setPage(entry,''); assert.equal(entry.page,null);
});

test('silinen kitabın açık seansı kapanır; normalize geçersiz seansı atar',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Kitap',author:'Yazar',status:'reading'});
  T.startSession(entry);
  T.removeBook(entry);
  assert.equal(T.S.session,null);
  const raw=JSON.parse(JSON.stringify(T.S)); raw.session={entryId:'yok',startedAt:'2026-01-01'};
  assert.equal(T.normalize(raw).session,null);
});

test('alıntı defteri bütün kitaplardaki alıntıları yeniden eskiye listeler',()=>{
  const T=fresh();
  const a=T.addBook({title:'A',author:'Y',status:'reading'}).entry, b=T.addBook({title:'B',author:'Y',status:'reading'}).entry;
  T.addQuote(a,'birinci alıntı metni'); a.quotes[0].at='2026-01-01';
  T.addQuote(b,'ikinci alıntı metni'); b.quotes[0].at='2026-02-01';
  assert.equal(T.allQuotes().map(q=>q.book.title).join(','),'B,A');
});

test('0.1 kaydındaki ödüllü kitap 0.2de silinip yeniden eklenince ödül tekrarlanmaz',()=>{
  const T=fresh();
  const {entry}=T.addBook({title:'Eski Kitap',author:'Yazar',status:'planned'});
  const book=T.S.books[entry.bookId];
  entry.status='read'; entry.finishedAt='2026-10-01';
  T.S.ledger.push({id:'t1',at:'2026-10-01',amount:50,reason:'read_base',refKey:'book:'+book.id+':read_base'});
  const bal=T.balance();
  T.S=T.normalize(JSON.parse(JSON.stringify(T.S)));
  assert.equal(T.balance(),bal,'geçiş jeton değiştirmez');
  T.removeBook(T.S.reading.find(r=>r.status==='read'));
  const again=readBook(T,{title:'Eski Kitap',author:'Yazar',pages:900});
  assert.equal(again.gained,0);
  assert.equal(T.balance(),bal);
});

module.exports={load,fresh,readBook};
