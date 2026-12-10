'use strict';
/* LumaRaf · kitap arama. Ad, yazar ya da ISBN ile Google Books'ta, sonuç yoksa Open Library'de arar.
   Yalnızca kullanıcı "Ara"ya bastığında (ya da barkod okuttuğunda) ağa çıkılır; giden tek şey arama metnidir. */

const BookSearch=(()=>{
  const isbnDigits=s=>String(s||'').toUpperCase().replace(/[^0-9X]/g,'');
  function isIsbn(s){
    const d=isbnDigits(s);
    if(!/^\d{9}[\dX]$|^\d{13}$/.test(d)) return false;
    if(d.length===13){ let t=0; for(let i=0;i<13;i++) t+=Number(d[i])*(i%2?3:1); return t%10===0; }
    let t=0; for(let i=0;i<10;i++) t+=(d[i]==='X'?10:Number(d[i]))*(10-i); return t%11===0;
  }
  const cleanTitle=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,140);
  const pages=n=>{ n=Math.round(Number(n)); return n>0&&n<=5000?n:null; };
  const pickIsbn=list=>{ const all=(list||[]).map(isbnDigits); return all.find(x=>x.length===13)||all.find(x=>x.length===10)||null; };

  function parseGoogle(json){
    return (json&&Array.isArray(json.items)?json.items:[]).map(it=>{
      const v=it.volumeInfo||{};
      return {title:cleanTitle(v.title),authors:(v.authors||[]).map(cleanTitle).filter(Boolean).slice(0,3),
        pages:pages(v.pageCount),year:/^\d{4}/.test(v.publishedDate||'')?Number(v.publishedDate.slice(0,4)):null,
        isbn:pickIsbn((v.industryIdentifiers||[]).map(x=>x.identifier)),source:'google'};
    }).filter(r=>r.title);
  }
  function parseOpenLibrary(json){
    return (json&&Array.isArray(json.docs)?json.docs:[]).map(d=>({
      title:cleanTitle(d.title),authors:(d.author_name||[]).map(cleanTitle).filter(Boolean).slice(0,3),
      pages:pages(d.number_of_pages_median),year:Number(d.first_publish_year)||null,isbn:pickIsbn(d.isbn),source:'openlibrary'
    })).filter(r=>r.title);
  }
  /* Aynı kitap birden çok baskıyla gelir: ad+yazar başına tek sonuç, sayfa sayısı olanı tercih edilir. */
  function merge(lists,limit=8){
    const out=new Map();
    for(const r of lists.flat()){
      const k=norm(r.title)+'|'+norm(r.authors[0]||'');
      const prev=out.get(k);
      if(!prev) out.set(k,{...r});
      else{ if(!prev.pages&&r.pages) prev.pages=r.pages; if(!prev.isbn&&r.isbn) prev.isbn=r.isbn; if(!prev.year&&r.year) prev.year=r.year; }
    }
    return [...out.values()].slice(0,limit);
  }
  function urls(q){
    const isbn=isIsbn(q)?isbnDigits(q):null;
    const gq=isbn?'isbn:'+isbn:q;
    return {isbn,
      google:'https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&q='+encodeURIComponent(gq),
      openlibrary:'https://openlibrary.org/search.json?limit=10&fields=title,author_name,number_of_pages_median,first_publish_year,isbn&'+(isbn?'isbn='+isbn:'q='+encodeURIComponent(q))};
  }
  async function getJson(url,ms=8000){
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=setTimeout(()=>ctl&&ctl.abort(),ms);
    try{ const r=await fetch(url,{signal:ctl&&ctl.signal}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
    finally{ clearTimeout(timer); }
  }
  async function search(q,{fetchJson=getJson}={}){
    q=String(q||'').trim().slice(0,120);
    if(q.length<2) throw new Error('Aramak için en az iki harf yaz.');
    const u=urls(q);
    let google=[], failures=0;
    try{ google=parseGoogle(await fetchJson(u.google)); }catch{ failures++; }
    let ol=[];
    if(google.length<3){ try{ ol=parseOpenLibrary(await fetchJson(u.openlibrary)); }catch{ failures++; } }
    if(failures===2) throw new Error('İnternete ulaşılamadı. Bilgileri elle de yazabilirsin.');
    let res=merge([google,ol]);
    if(u.isbn) res=res.map(r=>({...r,isbn:r.isbn||u.isbn}));
    return res;
  }
  return {isIsbn,isbnDigits,parseGoogle,parseOpenLibrary,merge,urls,search};
})();
