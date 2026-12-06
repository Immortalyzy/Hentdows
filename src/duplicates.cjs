// Adapted from Hentoid's DuplicateHelper, Cosine and ImagePHash algorithms.
function simplify(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g,'').replace(/[-_?!:;,~/\\|.+#'’"=&]/g,' ').replace(/\s+/g,' ').trim();}
function titleProfile(text) {
  const counts=new Map();
  for(let i=0;i+2<text.length;i++) {
    const key=text.slice(i,i+3);
    counts.set(key,(counts.get(key)||0)+1);
  }
  let squared=0;
  for(const count of counts.values())squared+=count*count;
  return {text,counts,length:Math.sqrt(squared)};
}
function profileSimilarity(a,b) {
  if(a.text===b.text)return a.text?1:0;
  if(!a.length||!b.length)return 0;
  let dot=0;
  for(const [key,count] of a.counts)dot+=count*(b.counts.get(key)||0);
  return dot/(a.length*b.length);
}
function cosine(a,b){return profileSimilarity(titleProfile(a),titleProfile(b));}
function identity(site,id){return `${['ehentai','exhentai'].includes(site)?'eh':site}:${id}`;}
function titleScore(a,b,sensitivity){
  a=simplify(a);b=simplify(b);const score=cosine(a,b);
  return checkedTitleScore(a,b,score,[.78,.8,.85][sensitivity]);
}
function checkedTitleScore(a,b,score,threshold){
  if(score<=threshold)return 0;
  if(score>.995)return score;
  const clean=s=>s.replace(/\d+/g,'').replace(/\b(chapter|chap|part|vol(?:ume)?|issue|update|gaiden|ex)\b/g,'').replace(/\s+/g,' ').trim();
  if(cosine(clean(a),clean(b))>score+.01){
    const bounds=s=>[...s.matchAll(/\d+/g)].filter(m=>m.index+m[0].length>=s.length*.8).slice(-2).map(m=>Number(m[0]));
    const x=bounds(a),y=bounds(b);if(!x.length||!y.length||Math.max(...x)<Math.min(...y)||Math.max(...y)<Math.min(...x))return 0;
  }
  return score;
}
function hashDistance(a,b){let n=a^b,different=0;while(n){different++;n&=n-1n;}return different;}
function hashSimilarity(a,b){if(!a||!b)return null;return 1-hashDistance(BigInt('0x'+a),BigInt('0x'+b))/64;}
function score(reference,candidate,options){
  const s=options.duplicateSensitivity??2,values=[];
  const tags=(b,kind)=>(b.tags||[]).filter(t=>t.startsWith(kind+':')).map(t=>simplify(t.slice(kind.length+1)));
  const languageA=tags(reference,'language'),languageB=tags(candidate,'language');
  if(options.duplicateLanguage&&languageA.length&&languageB.length&&!languageA.some(t=>languageB.includes(t)))return null;
  const artistA=tags(reference,'artist'),artistB=tags(candidate,'artist');
  const artistKey=s=>s.split(' ').sort().join(' ');
  if(options.duplicateArtist&&artistA.length&&artistB.length&&!artistA.some(a=>artistB.some(b=>artistKey(a)===artistKey(b))))return null;
  if(options.duplicateTitle)values.push(titleScore(reference.title,candidate.title,s));
  if(options.duplicateCover){const v=hashSimilarity(reference.coverHash,candidate.coverHash);if(v!==null)values.push(v>=[.8,.85,.9][s]?v:0);}
  if(!values.length)return null;const result=values.reduce((a,b)=>a+b,0)/values.length;return result>=[.8,.85,.9][s]?result:null;
}
const cos=Array.from({length:9},(_,u)=>Array.from({length:48},(_,x)=>Math.cos((2*x+1)/96*u*Math.PI)));
function perceptualHash(bitmap){
  if(bitmap.length!==48*48*4)return null;
  const rows=new Float64Array(48*9),blocks=new Float64Array(64);
  let total=0,min=255,max=0;
  for(let y=0;y<48;y++)for(let x=0;x<48;x++) {
    const i=4*(y*48+x),gray=.213*bitmap[i+2]+.715*bitmap[i+1]+.072*bitmap[i];
    total+=gray;min=Math.min(min,gray);max=Math.max(max,gray);
    blocks[Math.floor(y/6)*8+Math.floor(x/6)]+=gray;
    for(let u=0;u<9;u++)rows[y*9+u]+=cos[u][x]*gray;
  }
  if(max-min<1)return null; // A blank cover provides no visual evidence.
  const coeff=[];
  for(let v=0;v<8;v++)for(let x=0;x<8;x++){
    // Replace the constant brightness coefficient with the next horizontal frequency.
    const u=v===0&&x===0?8:x;
    let sum=0;
    for(let y=0;y<48;y++)sum+=rows[y*9+u]*cos[v][y];
    coeff.push(Math.round(sum*(u&&v?1:Math.SQRT1_2)));
  }
  const sorted=[...coeff].sort((a,b)=>a-b),median=(sorted[31]+sorted[32])/2;
  let hash=0n;
  for(let i=0;i<64;i++){
    // Symmetric artwork can have many equal coefficients. Use local brightness to break ties.
    const bit=coeff[i]===median?blocks[i]>total/64:coeff[i]>median;
    hash=(hash<<1n)|BigInt(bit);
  }
  return hash.toString(16).padStart(16,'0');
}
module.exports={simplify,cosine,titleProfile,profileSimilarity,checkedTitleScore,identity,titleScore,hashDistance,hashSimilarity,score,perceptualHash};
