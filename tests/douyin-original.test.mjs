import test from 'node:test';
import assert from 'node:assert/strict';
import {getDouyinPlaybackCandidates,downloadDouyinPlayback,allowedDouyinVideoHost} from '../src/douyin-original.mjs';
import {prepareVideoDownload} from '../src/video-download.mjs';
const link='https://v.douyin.com/88Hp5953bwc/';
const resolved=async()=>({ok:true,url:'https://www.douyin.com/share/video/7715778196449753765/',detectedType:'video'});
const fakeMP4=Buffer.alloc(900,0);fakeMP4.write('ftyp',4,'ascii');
const data={aweme_id:'7715778196449753765',video:{
 play_addr:{url_list:['https://v3-web.douyinvod.com/video.mp4']},
 download_addr:{url_list:['https://v3-web.douyinvod.com/watermarked.mp4']},
 cover:{url_list:['https://p16.douyinpic.com/cover.jpg']}}};
const html='<script>window._ROUTER_DATA = '+JSON.stringify({item:data})+';</script>';
const makeResponse=(bytes,type='text/html')=>({ok:true,status:200,headers:{get:k=>k==='content-type'?type:null},
 body:(async function*(){yield Buffer.from(bytes)})()});
test('allow Douyin CDN URLs and reject third-party hosts',()=>{
 assert.equal(allowedDouyinVideoHost('https://v3-web.douyinvod.com/clip.mp4'),true);
 assert.equal(allowedDouyinVideoHost('https://v.douyinvod.com.evil.com/clip.mp4'),false);
 assert.equal(allowedDouyinVideoHost('https://127.0.0.1/clip.mp4'),false);
 assert.equal(allowedDouyinVideoHost('http://v3-web.douyinvod.com/clip.mp4'),false);
});
test('read Douyin play_addr from share page and exclude watermarked download_addr',async()=>{
 const fetcher=async()=>makeResponse(Buffer.from(html));
 const result=await getDouyinPlaybackCandidates(link,{resolve:resolved,fetcher});
 assert.deepEqual(result.sources,['https://v3-web.douyinvod.com/video.mp4']);
});
test('download real source-shaped MP4 from Douyin share page',async()=>{
 const seen=[];
 const fetcher=async(u)=>{
  seen.push(u);
  return makeResponse(u.includes('/share/video/')?Buffer.from(html):fakeMP4,'video/mp4');
 };
 const data=await downloadDouyinPlayback(link,{resolve:resolved,fetcher});
 assert.equal(data.mime,'video/mp4');
 assert.deepEqual(data.data,fakeMP4);
 assert.ok(seen.every(u=>!u.includes('watermarked.mp4')));
});
test('never accept cover thumbnail as playback video',async()=>{
 const coverOnly='<script>window._ROUTER_DATA = '+JSON.stringify({item:{aweme_id:data.aweme_id,video:{cover:data.video.cover}}})+';</script>';
 await assert.rejects(()=>getDouyinPlaybackCandidates(link,{
  resolve:resolved,fetcher:async()=>makeResponse(Buffer.from(coverOnly))}),
  e=>e.code==='DOUYIN_PLAYBACK_SOURCE_MISSING');
});
test('video downloader uses Douyin direct source before blocked yt-dlp',async()=>{
 let called=false;
 const expected={data:fakeMP4,mime:'video/mp4',filename:'NawDownloader-Douyin.mp4'};
 const r=await prepareVideoDownload(link,'douyin',{resolve:resolved,
  douyinFetch:async()=>expected,executor:async()=>{called=true;throw Error('yt-dlp blocked')}});
 assert.equal(r.data.length,900);
 assert.equal(called,false);
});
