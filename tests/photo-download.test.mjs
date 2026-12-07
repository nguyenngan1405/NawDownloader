import test from 'node:test';
import assert from 'node:assert/strict';
import {buildZip,preparePhotoDownload,allowedImageSource} from '../src/photo-download.mjs';
const jpeg=Buffer.concat([Buffer.from([255,216,255,224]),Buffer.alloc(256,13)]);
const base={ok:true,platform:'tiktok',items:[
 {index:1,kind:'image',watermarkVerified:true,downloadable:true,originalUrl:'https://p16.tiktokcdn.com/abc.jpg'},
 {index:2,kind:'image',watermarkVerified:true,downloadable:true,originalUrl:'https://p16.tiktokcdn.com/def.jpg'}]};
test('reject private endpoints, unknown hosts, and similar deceptive hostnames',()=>{
 assert.equal(allowedImageSource('https://p16.tiktokcdn.com/a.jpg'),true);
 assert.equal(allowedImageSource('https://tiktokcdn.com.evil.org/a.jpg'),false);
 assert.equal(allowedImageSource('https://127.0.0.1/a.jpg'),false);
 assert.equal(allowedImageSource('http://p16.tiktokcdn.com/a.jpg'),false);
});
test('no verification means selected images never trigger a fetch',async()=>{
 let called=false;
 const inspect=async()=>({...base,items:base.items.map(x=>({...x,watermarkVerified:false}))});
 await assert.rejects(()=>preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',[1],{
  inspect,fetcher:async()=>{called=true}
 }),e=>e.code==='PHOTO_ORIGINAL_UNAVAILABLE');
 assert.equal(called,false);
});
test('download one independently verified image with strict JPEG signature',async()=>{
 const inspect=async()=>base;
 const fetcher=async()=>({ok:true,status:200,headers:{get:(k)=>k==='content-type'?'image/jpeg':null},
  body:(async function*(){yield jpeg})()});
 const result=await preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',[1],{inspect,fetcher});
 assert.equal(result.mime,'image/jpeg');
 assert.deepEqual(result.data,jpeg);
});
test('bundle two verified images into a readable ZIP',async()=>{
 const inspect=async()=>base;
 const fetcher=async()=>({ok:true,status:200,headers:{get:(k)=>k==='content-type'?'image/jpeg':null},
  body:(async function*(){yield jpeg})()});
 const result=await preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',[1,2],{inspect,fetcher});
 assert.equal(result.mime,'application/zip');
 assert.equal(result.filename,'NawDownloader-album.zip');
 assert.equal(result.data.readUInt32LE(0),0x04034b50);
 assert.equal(result.data.readUInt32LE(result.data.length-22),0x06054b50);
});
test('no selection and duplicate selection rejected',async()=>{
 for(const indexes of [[],[1,1]]){
 await assert.rejects(()=>preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',indexes),
  e=>e.code==='PHOTO_SELECTION_INVALID');
 }
});

test('more than 12 selected photos is allowed when files are small and verified',async()=>{
 const many=Array.from({length:16},(_,i)=>({
  index:i+1,kind:'image',watermarkVerified:true,downloadable:true,
  originalUrl:'https://p16.tiktokcdn.com/photo-'+i+'.jpg'}));
 const inspect=async()=>({ok:true,items:many});
 const fetcher=async()=>({ok:true,status:200,headers:{get:k=>k==='content-type'?'image/jpeg':null},
  body:(async function*(){yield jpeg})()});
 const data=await preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',
   many.map(x=>x.index),{inspect,fetcher});
 assert.equal(data.mime,'application/zip');
 assert.equal(data.data.readUInt16LE(data.data.length-22+10),16);
});

test('allow first-party TikTok imagePost original without watermark flag',async()=>{
 const inspect=async()=>({ok:true,items:[{index:1,kind:'image',watermarkVerified:false,
  downloadable:true,originalSourceKind:'imagePost.imageURL',
  originalUrl:'https://p16.tiktokcdn.com/original-photo.jpeg'}]});
 const fetcher=async()=>({ok:true,status:200,headers:{get:k=>k==='content-type'?'image/jpeg':null},
  body:(async function*(){yield jpeg})()});
 const result=await preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',[1],{inspect,fetcher});
 assert.equal(result.mime,'image/jpeg');
 assert.deepEqual(result.data,jpeg);
});
test('reject thumbnail-only and spoofed original source kinds',async()=>{
 for(const originalSourceKind of ['displayImage','thumbnail',undefined]){
 const inspect=async()=>({ok:true,items:[{index:1,kind:'image',downloadable:true,
  originalUrl:'https://p16.tiktokcdn.com/thumb.jpg',originalSourceKind}]});
 await assert.rejects(()=>preparePhotoDownload('https://www.tiktok.com/@a/photo/1','tiktok',[1],{inspect}),
  e=>e.code==='PHOTO_ORIGINAL_UNAVAILABLE');
 }
});

test('Douyin first-party image-post original downloads without reinspection',async()=>{
 let inspectCalls=0;
 const inspect=async()=>{inspectCalls++;return {ok:true,items:[{
  index:1,kind:'image',originalSourceKind:'douyin-post-image',
  originalUrl:'https://p16.douyinpic.com/original.jpeg',downloadable:true,
  watermarkVerified:false
 }]}};
 const fetcher=async()=>({ok:true,status:200,headers:{get:k=>k==='content-type'?'image/jpeg':null},
  body:(async function*(){yield jpeg})()});
 const result=await preparePhotoDownload('https://v.douyin.com/mV07FRFJKe4/','douyin',[1],{inspect,fetcher});
 assert.equal(inspectCalls,1);
 assert.equal(result.mime,'image/jpeg');
});
test('Douyin cover-only preview remains unavailable for photo download',async()=>{
 const inspect=async()=>({ok:true,items:[{index:1,kind:'image',downloadable:false,thumbnail:'https://p16.douyinpic.com/cover.jpg'}]});
 await assert.rejects(()=>preparePhotoDownload('https://v.douyin.com/SIMSCNLrLEg/','douyin',[1],{inspect}),
  err=>err.code==='PHOTO_ORIGINAL_UNAVAILABLE');
});
