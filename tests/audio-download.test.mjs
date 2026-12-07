import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {prepareAudioDownload,AudioDownloadError} from '../src/audio-download.mjs';

const clean='https://www.tiktok.com/@author/video/123456789';
const resolve=async url=>({ok:true,url,detectedType:'video'});
test('M4A audio endpoint creates bounded file with controlled filename',async()=>{
 let invoked=false;
 const executor=async(url,opts)=>{
  invoked=true;
  assert.equal(url,clean);
  assert.equal(opts.audioFormat,'m4a');
  assert.equal(opts.noPlaylist,true);
  const file=opts.output.replace('%(ext)s','m4a');
  await writeFile(file,Buffer.alloc(2048,0x55));
 };
 const result=await prepareAudioDownload(clean,'tiktok',{executor,resolve});
 assert.equal(invoked,true);
 assert.equal(result.mime,'audio/mp4');
 assert.equal(result.filename,'NawDownloader-audio.m4a');
 assert.equal(result.data.length,2048);
});
test('audio never allows unconfigured platforms',async()=>{
 await assert.rejects(()=>prepareAudioDownload('https://www.instagram.com/reel/123','instagram'),
  err=>err instanceof AudioDownloadError&&err.code==='AUDIO_PLATFORM_UNSUPPORTED');
});
test('photo albums cannot be misclassified as audio videos',async()=>{
 const mocked=async()=>({ok:true,url:clean,detectedType:'image'});
 await assert.rejects(()=>prepareAudioDownload(clean,'tiktok',{resolve:mocked}),
  err=>err.code==='AUDIO_NOT_VIDEO');
});
test('upstream failure yields controlled error instead of leaking stdout',async()=>{
 const executor=async()=>{throw new Error('Login required: secret_cookie_should_not_appear')};
 await assert.rejects(()=>prepareAudioDownload(clean,'tiktok',{executor,resolve}),
  err=>err.code==='AUDIO_UPSTREAM_RESTRICTED'&&!err.message.includes('secret_cookie'));
});
test('audio rejects output larger than 25MB',async()=>{
 const executor=async(url,opts)=>{await writeFile(opts.output.replace('%(ext)s','m4a'),Buffer.alloc(25*1024*1024+1))};
 await assert.rejects(()=>prepareAudioDownload(clean,'tiktok',{executor,resolve}),
  err=>err.code==='AUDIO_SIZE_INVALID');
});
