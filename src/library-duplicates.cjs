const {simplify,titleProfile,profileSimilarity,checkedTitleScore,hashDistance}=require('./duplicates.cjs');

function prepareTitle(title) {
  // Keep explicit volume/chapter numbers even if the display title puts them in brackets.
  const numbers=new Map();
  for(const match of title.normalize('NFKC').toLowerCase().matchAll(/\b(vol(?:ume)?|ch(?:ap(?:ter)?)?|part|issue)\.?\s*(\d+(?:\.\d+)?)/g)) {
    const unit=match[1].startsWith('v')?'volume':match[1].startsWith('ch')?'chapter':match[1];
    numbers.set(unit,Number(match[2]));
  }
  return {profile:titleProfile(simplify(title)),numbers};
}

function matchTitles(a,b) {
  for(const [unit,num] of a.numbers)if(b.numbers.has(unit)&&b.numbers.get(unit)!==num)return 0;
  return checkedTitleScore(a.profile.text,b.profile.text,profileSimilarity(a.profile,b.profile),.8);
}

function tier(match) {
  if(match.titleScore&&match.coverDistance!==null)return 0;
  return match.titleScore||match.coverDistance<=6?1:2;
}

async function findLibraryDuplicates(books,ids,loadHash,signal,onProgress) {
  const byId=new Map(books.map(book=>[book.id,book]));
  const groups=new Map();
  for(const id of new Set(ids)){
    const book=byId.get(id);
    if(!book)throw new Error('A selected book is no longer in the library. Refresh the selection and try again.');
    groups.set(id,{book,matches:[]});
  }
  if(!groups.size)return [];
  async function prepare(book,compareCover) {
    signal.throwIfAborted();
    const hash=compareCover&&!book.missing?await loadHash(book):null;
    return {title:prepareTitle(book.title),hash:hash?BigInt('0x'+hash):null};
  }
  const references=new Map();
  let compareCovers=false;
  for(const [id,{book}] of groups) {
    const prepared=await prepare(book,true);
    references.set(id,prepared);
    groups.get(id).hasCoverHash=prepared.hash!==null;
    if(prepared.hash!==null)compareCovers=true;
  }
  let checked=0,comparisons=0,lastUpdate=0;
  for(const book of books) {
    signal.throwIfAborted();
    const candidate=references.get(book.id)??await prepare(book,compareCovers);
    for(const [id,reference] of references) {
      if(++comparisons%512===0){
        await new Promise(resolve=>setImmediate(resolve));
        signal.throwIfAborted();
      }
      if(id===book.id||(references.has(book.id)&&id>book.id))continue;
      const titleScore=matchTitles(reference.title,candidate.title);
      let coverDistance=null;
      if(reference.hash!==null&&candidate.hash!==null) {
        const distance=hashDistance(reference.hash,candidate.hash);
        if(distance<=12)coverDistance=distance;
      }
      if(!titleScore&&coverDistance===null)continue;
      groups.get(id).matches.push({book,titleScore,coverDistance});
      if(groups.has(book.id))groups.get(book.id).matches.push({book:byId.get(id),titleScore,coverDistance});
    }
    checked++;
    if(Date.now()-lastUpdate>=200||checked===books.length){
      onProgress(checked,books.length);
      lastUpdate=Date.now();
    }
  }
  signal.throwIfAborted();
  const strongest=match=>Math.max(match.titleScore,1-(match.coverDistance??64)/64);
  for(const {matches} of groups.values())matches.sort((a,b)=>tier(a)-tier(b)||strongest(b)-strongest(a)||
    (a.coverDistance??64)-(b.coverDistance??64)||b.titleScore-a.titleScore||a.book.id-b.book.id);
  return [...groups.values()];
}
module.exports={findLibraryDuplicates};
