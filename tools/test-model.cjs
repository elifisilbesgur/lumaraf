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
  ...(typeof addNote==='function'?{addNote,addQuote,startSession,endSession,setPage}:{})};`,ctx,{filename:'lumaraf-model.js'});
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

module.exports={load,fresh,readBook};
