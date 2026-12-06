// Only generated covers and manifests in newly created storage locations.
const {app,nativeImage}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {createApplication}=require('../src/main.cjs');
fs.mkdirSync('artifacts',{recursive:true});
const profile=fs.mkdtempSync(path.resolve('artifacts','duplicate-smoke-'));
const first=path.join(profile,'first'),second=path.join(profile,'second');
app.setPath('userData',profile);app.setPath('sessionData',profile);app.disableHardwareAcceleration();
fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({downloadRoot:first,library:{endless:false}}));

function artwork(){
  const width=192,bitmap=Buffer.alloc(width*width*4,255);
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const index=(y*width+x)*4;
    bitmap[index]=(Math.floor(x/21)*71+Math.floor(y/15)*31)%256;
    bitmap[index+1]=(x*x+y*5)%251;
    bitmap[index+2]=(x<110&&y>95)?30:200;
  }
  return nativeImage.createFromBitmap(bitmap,{width,height:width});
}
function book(root,name,title,filename,data){
  const directory=path.join(root,name);fs.mkdirSync(directory,{recursive:true});
  fs.writeFileSync(path.join(directory,filename),data);
  fs.writeFileSync(path.join(directory,'content.json'),JSON.stringify({schemaVersion:1,status:'complete',
    title,site:'hitomi',sourceId:name,tags:['language:english'],files:[{index:0,name:filename,bytes:data.length}]}));
  return path.join(directory,filename);
}
async function until(check,label){
  for(let i=0;i<200;i++){if(await check())return;await delay(30);}
  throw new Error('Timed out waiting for '+label);
}

app.whenReady().then(async()=>{
  const image=artwork();
  book(first,'1','Winter Garden','cover.png',image.toPNG());
  book(first,'2','Solitary Star','missing.png',Buffer.from('bad cover'));
  const renamed=book(second,'3','Renamed edition','cover.jpg',image.resize({width:96,height:96}).toJPEG(78));
  book(second,'4','[Studio] Winter Garden','missing.png',Buffer.from('bad cover'));
  const {win,library,libraryReady}=await createApplication({show:false,offscreen:true,dataPath:profile});
  await libraryReady;await library.call('addRoot',second);await library.call('scan');
  const js=code=>win.webContents.executeJavaScript(code);
  const firstId=(await library.call('roots')).find(r=>r.path===first).id;
  await until(()=>js("document.querySelectorAll('#library-location option').length===3"),'storage locations');
  await js(`const locationFilter=document.querySelector('#library-location');locationFilter.value=${firstId};locationFilter.dispatchEvent(new Event('change'))`);
  await until(()=>js("document.querySelectorAll('.book').length===2"),'filtered library');
  await js("for(const row of document.querySelectorAll('.book'))row.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))");
  await js("document.querySelector('.book').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('#book-context-menu [data-action=duplicates]').click()");
  const groups=()=>js("[...document.querySelectorAll('.duplicate-group summary')].map(e=>e.textContent).sort()");
  await until(async()=>(await groups()).length===2,'results');
  assert.deepEqual(await groups(),['Solitary Star · 0 possible duplicates','Winter Garden · 2 possible duplicates']);
  await until(()=>js("document.querySelectorAll('.duplicate-group[open] .duplicate-book').length===3"),'expanded results');
  const content=await js("document.querySelector('.duplicate-group[open]').textContent");
  assert.match(content,/Renamed edition.*cover/i);assert.match(content,/\[Studio\] Winter Garden.*Title 100%/);
  await js("[...document.querySelectorAll('.duplicate-title')].find(e=>e.textContent==='Renamed edition').click()");
  await until(()=>js("document.querySelector('#library-dialog h2').textContent==='Renamed edition'"),'book details');
  await js("[...document.querySelectorAll('#library-dialog button')].find(e=>e.textContent==='Back to duplicate results').click()");
  assert.equal((await groups()).length,2);
  await js("document.querySelector('#library-dialog-close').click()");
  fs.writeFileSync(renamed,'cover replaced');
  await js("const actions=document.querySelector('#library-action');actions.value='duplicates';actions.dispatchEvent(new Event('change'))");
  await until(async()=>(await groups()).includes('Winter Garden · 1 possible duplicate'),'changed cover invalidates cache');
  assert.equal((await library.call('query',{})).total,4);
  console.log('Selected library duplicate smoke passed');
  win.close();app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
