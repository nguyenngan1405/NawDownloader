import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script,runInNewContext} from 'node:vm';

test('preview JS parses and has one-tap Paste workflow',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const start=html.indexOf('<script>');
 const end=html.indexOf('</script>',start);
 assert.ok(start>=0&&end>start,'inline preview script');
 const js=html.slice(start+'<script>'.length,end);
 assert.doesNotThrow(()=>new Script(js));
 assert.ok(js.includes('navigator.clipboard?.readText'));
 assert.ok(js.includes('form.requestSubmit()'));
 assert.ok(html.includes('id="paste"'));
 assert.ok(html.includes('id="downloadBar"'));
 assert.ok(html.indexOf('id="downloadBar"')<html.indexOf('id="items"'));
 assert.ok(html.includes('position:sticky'));
 assert.ok(html.includes('Mặc định chuẩn bị ảnh để lưu vào ứng dụng Ảnh'));
 assert.ok(!html.includes('id="inspect"'));
 assert.ok(js.includes("input.addEventListener('input'"));
 assert.ok(js.includes('isInspecting=true'));
 assert.ok(js.includes('isInspecting=false'));
});

test('iPhone gallery share includes every checked photo and has no six-image cap',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const js=html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
 assert.match(js,/const batch=\[\.\.\.selectedImageIndices\]/);
 assert.match(js,/for\(const \[position,index\] of batch\.entries\(\)\)/);
 assert.doesNotMatch(js,/selectedImageIndices\.slice\(0,6\)/);
 assert.doesNotMatch(js,/nhóm tiếp theo|prepareNextPhotoBatch/);
 assert.match(js,/navigator\.share\(\{files:pendingShare\}\)/);
});

test('select 15 photos yields exactly 15 files in one share payload',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const begin=html.indexOf('async function prepareSelectedPhotos(){');
 const end=html.indexOf("sharePhotos.addEventListener('click'",begin);
 assert.ok(begin>0&&end>begin);
 const fnSource=html.slice(begin,end);
 const requests=[];
 const status={textContent:'',className:''};
 const sharePhotos={hidden:true,disabled:true};
 const selection=Array.from({length:15},(_,i)=>i+1);
 const ctx={
  selectedImageIndices:[...selection],pendingShare:null,pendingShareCount:0,
  sharePhotos,status,input:{value:'https://vt.tiktok.com/example/'},lastData:{snapshotId:'test-snapshot'},
  File:class FakeFile{constructor(data,name,options){this.data=data;this.name=name;this.type=options.type}},
  navigator:{share:async()=>{},canShare:({files})=>files.length===15},
  fetch:async(_url,options)=>{
   const {index}=JSON.parse(options.body);requests.push(index);
   return {ok:true,blob:async()=>({size:1200,type:'image/jpeg'})};
  },
  Error,Set,Number,JSON
 };
 runInNewContext(fnSource+'\nthis.prepareSelectedPhotos=prepareSelectedPhotos;',ctx);
 await ctx.prepareSelectedPhotos();
 assert.deepEqual(requests,selection);
 assert.equal(ctx.pendingShareCount,15);
 assert.equal(ctx.pendingShare.length,15);
 assert.equal(new Set(ctx.pendingShare.map(f=>f.name)).size,15);
 assert.equal(ctx.selectedImageIndices.length,0);
 assert.equal(sharePhotos.hidden,false);
 assert.equal(sharePhotos.disabled,false);
 assert.match(status.textContent,/15\/15/);
});
test('missing image must not open a partial share payload',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const begin=html.indexOf('async function prepareSelectedPhotos(){');
 const end=html.indexOf("sharePhotos.addEventListener('click'",begin);
 let count=0;
 const ctx={
  selectedImageIndices:Array.from({length:15},(_,i)=>i+1),
  pendingShare:null,pendingShareCount:0,
  sharePhotos:{hidden:true,disabled:true},status:{textContent:'',className:''},
  input:{value:'https://vt.tiktok.com/example/'},lastData:{snapshotId:'test-snapshot'},
  File:class FakeFile{constructor(d,n){this.name=n}},
  navigator:{canShare:()=>true,share:async()=>{throw Error('Must not share')}},
  fetch:async()=>{
   count++;
   return count===10?{ok:false,json:async()=>({message:'Ảnh số 10 không tải được'})}:
    {ok:true,blob:async()=>({type:'image/jpeg',size:1024})};
  },Error,Set,Number,JSON
 };
 runInNewContext(html.slice(begin,end)+'\nthis.prepareSelectedPhotos=prepareSelectedPhotos;',ctx);
 await assert.rejects(()=>ctx.prepareSelectedPhotos(),/Ảnh số 10 không tải được/);
 assert.equal(ctx.pendingShare,null);
 assert.equal(ctx.sharePhotos.hidden,true);
});
