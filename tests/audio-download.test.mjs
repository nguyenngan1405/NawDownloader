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

test('Douyin audio uses first-party playback MP4 and ffmpeg converter before yt-dlp',async()=>{
 let ytCalled=false,convertCalled=false;
 const original=Buffer.alloc(1024,1),output=Buffer.alloc(512,2);
 const result=await prepareAudioDownload('https://v.douyin.com/88Hp5953bwc/','douyin',{
  resolve:async()=>({ok:true,url:'https://www.douyin.com/share/video/7715778196449753765/',detectedType:'video'}),
  douyinFetch:async()=>({data:original,mime:'video/mp4'}),
  convert:async(bytes)=>{convertCalled=true;assert.deepEqual(bytes,original);return output},
  executor:async()=>{ytCalled=true;throw Error('yt-dlp blocked')}
 });
 assert.equal(result.mime,'audio/mp4');
 assert.deepEqual(result.data,output);
 assert.equal(convertCalled,true);
 assert.equal(ytCalled,false);
});

test('Douyin audio source retries twice and never runs blocked yt-dlp',async()=>{
 let attempts=0,ytCalled=false;
 await assert.rejects(()=>prepareAudioDownload('https://v.douyin.com/88Hp5953bwc/','douyin',{
  resolve:async()=>({ok:true,url:'https://www.douyin.com/share/video/7715778196449753765/',detectedType:'video'}),
  douyinFetch:async()=>{attempts++;const e=new Error('expired');e.code='DOUYIN_PLAYBACK_FETCH_FAILED';throw e},
  executor:async()=>{ytCalled=true}
 }),e=>e.code==='AUDIO_DOUYIN_SOURCE_UNAVAILABLE');
 assert.equal(attempts,2);
 assert.equal(ytCalled,false);
});
