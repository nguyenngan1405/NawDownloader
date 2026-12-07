import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSocialUrl,recognizeSocialType,normalizeSocialMetadata,inspectSocialMedia} from '../src/social-inspect.mjs';
test('recognize video / multi-media post routes and reject hostile domains',()=>{
 assert.equal(recognizeSocialType('https://www.instagram.com/reel/Abc123/','instagram'),'video');
 assert.equal(recognizeSocialType('https://www.instagram.com/p/Abc123/','instagram'),'unknown');
 assert.equal(recognizeSocialType('https://www.facebook.com/reel/12345','facebook'),'video');
 assert.equal(validateSocialUrl('https://instagram.com.evil.test/reel/x','instagram'),null);
 assert.equal(validateSocialUrl('http://www.facebook.com/reel/123','facebook'),null);
});
test('normalize an Instagram carousel and leave downloading disabled',()=>{
 const meta={entries:[
  {id:'a',ext:'jpg',title:'First',thumbnail:'https://cdn.example/1.jpg'},
  {id:'b',ext:'jpg',title:'Second',thumbnail:'https://cdn.example/2.jpg'},
 ]};
 const data=normalizeSocialMetadata(meta,'instagram');
 assert.equal(data.mediaCount,2);
 assert.equal(data.detectedType,'image');
 assert.equal(data.items[1].kind,'image');
 assert.equal(data.items.every(i=>i.downloadable===false),true);
 assert.equal(data.watermarkVerified,false);
});
test('rank highest quality Facebook metadata without exposing media URL',async()=>{
 const extractor=async()=>({id:'fb1',title:'Test',thumbnail:'https://example.org/thumb.jpg',formats:[
  {format_id:'sd',vcodec:'h264',height:480,tbr:800,url:'https://example.org/sd.mp4'},
  {format_id:'hd',vcodec:'h264',height:1080,tbr:2000,url:'https://example.org/hd.mp4'}
 ]});
 const data=await inspectSocialMedia('https://www.facebook.com/reel/123','facebook',extractor);
 assert.equal(data.ok,true);
 assert.equal(data.items[0].highestAvailableHeight,1080);
 assert.equal(data.items[0].downloadable,false);
 assert.equal(JSON.stringify(data).includes('hd.mp4'),false);
});
test('fail closed for Instagram login wall',async()=>{
 const extractor=async()=>{throw new Error('Login required')};
 const result=await inspectSocialMedia('https://www.instagram.com/reel/ABC/','instagram',extractor);
 assert.equal(result.error,'SOCIAL_ACCESS_RESTRICTED');
});
test('Threads public URL is accepted but not presented as verified download',async()=>{
 const fake=async()=>({
   ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from(
     '<html><meta property="og:title" content="Example post"><meta property="og:image" content="https://cdn.example/preview.jpg"></html>'
   )})()
 });
 const result=await inspectSocialMedia('https://www.threads.com/@example/post/abc','threads',fake);
 assert.equal(result.platform,'threads');
 assert.equal(result.ok,true);
 assert.equal(result.detectedType,'unknown');
 assert.equal(result.items[0].kind,'preview');
 assert.equal(result.items[0].downloadable,false);
 assert.equal(result.downloadReady,false);
});

test('Threads share link resolves to a post without fetching unrelated sites',async()=>{
 const paths=[];
 const fetcher=async u=>{
   paths.push(u);
   if(u.includes('/share/'))return {status:302,headers:{get:()=> 'https://www.threads.com/@test/post/ABC'},ok:false};
   return {status:200,ok:true,headers:{get:()=>null},body:(async function*(){
     yield Buffer.from('<meta property="og:image" content="https://cdn.example/thumb.png"><meta property="og:title" content="Public"/>');
   })()};
 };
 const result=await inspectSocialMedia('https://www.threads.com/share/BAFWDEDGdD','threads',fetcher);
 assert.equal(result.ok,true);
 assert.equal(result.items[0].kind,'preview');
 assert.equal(paths.length,2);
});
test('Threads redirects to other domains are blocked',async()=>{
 const fetcher=async()=>({status:302,headers:{get:()=> 'https://127.0.0.1/private'},ok:false});
 const result=await inspectSocialMedia('https://www.threads.com/share/BAFWDEDGdD','threads',fetcher);
 assert.equal(result.error,'THREADS_UNSAFE_REDIRECT');
});

test('Threads OG video marks a candidate but never exposes video download URL',async()=>{
 const fake=async()=>({ok:true,headers:{get:()=>null},body:(async function*(){
  yield Buffer.from('<meta property="og:image" content="https://cdn.example/cover.jpg"><meta property="og:video" content="https://cdn.example/private.mp4"><meta property="og:video:type" content="video/mp4">');
 })()});
 const r=await inspectSocialMedia('https://www.threads.com/@test/post/abc','threads',fake);
 assert.equal(r.ok,true);
 assert.equal(r.detectedType,'unknown');
 assert.equal(r.items[0].candidateMediaType,'video');
 assert.equal(r.items[0].downloadable,false);
 assert.equal(JSON.stringify(r).includes('private.mp4'),false);
});
