const {test}=require('node:test'),assert=require('node:assert/strict');
const {identity,simplify,cosine,score,perceptualHash,hashSimilarity}=require('../src/duplicates.cjs');
const {DEFAULT_DOWNLOADS}=require('../src/settings.cjs');
const {findLibraryDuplicates}=require('../src/library-duplicates.cjs');
test('duplicate identity joins E-hentai and ExHentai but keeps Hitomi independent',()=>{
  assert.equal(identity('ehentai',42),identity('exhentai',42));assert.notEqual(identity('hitomi',42),identity('ehentai',42));
});
test('duplicate similarity removes title annotations and distinguishes artists, language and chapters',()=>{
  const reference={title:'[Circle] Winter Garden [English]',tags:['artist:Alice Smith','language:english']};
  const options={...DEFAULT_DOWNLOADS,duplicateCover:false};
  assert.equal(simplify(reference.title),'winter garden');assert.equal(cosine('winter garden','winter garden'),1);
  assert.equal(score(reference,{title:'Winter Garden',tags:['artist:Smith Alice']},options),1);
  assert.equal(score(reference,{title:'Winter Garden',tags:['artist:Bob']},options),null);
  assert.equal(score(reference,{title:'Winter Garden',tags:['language:japanese']},{...options,duplicateLanguage:true}),null);
  assert.equal(score({title:'A Long Winter Garden Chapter 01'},{title:'A Long Winter Garden Chapter 02'},options),null);
  assert.equal(score(reference,{title:'Totally unrelated'},options),null);
});
test('perceptual cover hashes tolerate brightness changes and reject unrelated structure',()=>{
  const bitmap=Buffer.alloc(48*48*4,255),brighter=Buffer.from(bitmap),other=Buffer.from(bitmap);
  for(let y=0;y<48;y++)for(let x=0;x<48;x++)for(let c=0;c<3;c++){
    bitmap[(y*48+x)*4+c]=x<24?20:200;brighter[(y*48+x)*4+c]=x<24?30:230;other[(y*48+x)*4+c]=y<24?200:20;
  }
  const a=perceptualHash(bitmap),b=perceptualHash(brighter),c=perceptualHash(other);
  assert.ok(hashSimilarity(a,b)>.9);assert.ok(hashSimilarity(a,c)<.9);assert.equal(hashSimilarity(a,a),1);
  assert.equal(hashSimilarity(a,null),null);
  assert.equal(perceptualHash(Buffer.alloc(48*48*4,255)),null);
});

test('selected books independently match by title or cover across the full candidate set',async()=>{
  const books=[
    ['Winter Garden [Vol. 1]','91abcdefabcdef01'],
    ['[Studio] Winter Garden [Vol. 1]','91abcdefabcdef01'],
    ['Another name entirely','91abcdefabcdef02'],
    ['Winter Garden [Vol. 1]',null],
    ['Winter Garden [Vol. 2]',null],
    ['Unrelated',null],
  ].map(([title,hash],id)=>({id:id+1,title,hash}));
  const loaded=[],progress=[];
  const groups=await findLibraryDuplicates(books,[2,1,6,2],async book=>{
    loaded.push(book.id);return book.hash;
  },new AbortController().signal,(checked,total)=>progress.push([checked,total]));
  assert.deepEqual(groups.map(g=>g.book.id),[2,1,6]);
  assert.deepEqual(groups[0].matches.map(m=>m.book.id),[1,4,3]);
  assert.deepEqual(groups[1].matches.map(m=>[m.book.id,m.titleScore,m.coverDistance]),[[2,1,0],[4,1,null],[3,0,2]]);
  assert.deepEqual(groups[2].matches,[]);
  assert.equal(groups[2].hasCoverHash,false);
  assert.deepEqual(loaded.sort(),[1,2,3,4,5,6]);
  assert.deepEqual(progress.at(-1),[6,6]);
});

test('cover cutoff includes twelve differing bits and excludes thirteen',async()=>{
  const books=['0000000000000000','0000000000000fff','0000000000001fff'].map((hash,id)=>({id:id+1,hash,title:''}));
  const [group]=await findLibraryDuplicates(books,[1],async b=>b.hash,new AbortController().signal,()=>{});
  assert.deepEqual(group.matches.map(m=>m.coverDistance),[12]);
});

test('closing a running check stops loading new covers',async()=>{
  const controller=new AbortController(),loaded=[];
  const books=[1,2,3].map(id=>({id,title:'Book '+id}));
  await assert.rejects(findLibraryDuplicates(books,[1],async b=>{
    loaded.push(b.id);return 'abcdef0123456789';
  },controller.signal,()=>controller.abort()),{name:'AbortError'});
  assert.deepEqual(loaded,[1]);
});
