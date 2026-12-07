import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chooseNoWatermarkFormat,prepareVideoDownload} from '../src/video-download.mjs';
const url='https://www.tiktok.com/@creator/video/12345';
const resolve=async x=>({ok:true,url:x,detectedType:'video'});
const formats=[
 {format_id:'watermarked',format_note:'Download watermarked',vcodec:'h264',height:2160},
 {format_id:'clean-720',format_note:'Without watermark',vcodec:'h264',height:720,tbr:1500},
 {format_id:'clean-1080',format_note:'No watermark',vcodec:'h264',height:1080,tbr:3000},
 {format_id:'audio',vcodec:'none',height:null},
];
test('rank highest clean format, ignoring watermarked 4K and audio',()=>{
 assert.equal(chooseNoWatermarkFormat(formats)?.format_id,'clean-1080');
 assert.equal(chooseNoWatermarkFormat([{...formats[0]}]),null);
});
test('metadata without explicit no-watermark evidence must be rejected',async()=>{
 const execute=async()=>({formats:[{format_id:'h264-1080',vcodec:'h264',height:1080}]});
 await assert.rejects(()=>prepareVideoDownload(url,'tiktok',{executor:execute,resolve}),
  e=>e.code==='VIDEO_NO_CLEAN_SOURCE');
});
test('clean video download selects 1080p mp4 and fixed file name',async()=>{
 let pass=0;
 const execute=async(u,options)=>{
  pass++;
  if(options.dumpSingleJson)return {duration:20,formats};
  assert.equal(options.format,'clean-1080');
  assert.equal(options.noPlaylist,true);
  await writeFile(options.output.replace('%(ext)s','mp4'),Buffer.alloc(1200,3));
 };
 const result=await prepareVideoDownload(url,'tiktok',{executor:execute,resolve});
 assert.equal(pass,2);
 assert.equal(result.mime,'video/mp4');
 assert.equal(result.quality.height,1080);
 assert.equal(result.data.length,1200);
});
test('do not download when metadata is watermarked only',async()=>{
 let attemptedDownload=false;
 const execute=async(u,opts)=>{if(opts.dumpSingleJson)return {formats:[formats[0]]};attemptedDownload=true};
 await assert.rejects(()=>prepareVideoDownload(url,'tiktok',{executor:execute,resolve}),
  e=>e.code==='VIDEO_NO_CLEAN_SOURCE');
 assert.equal(attemptedDownload,false);
});
test('photo links are never passed to yt-dlp',async()=>{
 let called=false;
 await assert.rejects(()=>prepareVideoDownload(url,'tiktok',{
  executor:async()=>{called=true},
  resolve:async()=>({ok:true,url,detectedType:'image'})}),e=>e.code==='NOT_A_VIDEO');
 assert.equal(called,false);
});

test('explicit no-watermark metadata flag is sufficient without format name',()=>{
 const choice=chooseNoWatermarkFormat([
  {format_id:'source720',format_note:'h264',vcodec:'h264',height:720,is_watermarked:false},
  {format_id:'source1080',format_note:'h264',vcodec:'h264',height:1080,watermark:false},
  {format_id:'source4k',format_note:'h264',vcodec:'h264',height:2160,has_watermark:true}
 ]);
 assert.equal(choice.format_id,'source1080');
});
test('an explicit watermark flag cannot be overridden by a format name',()=>{
 const choice=chooseNoWatermarkFormat([
  {format_id:'no-watermark-4k',vcodec:'h264',height:2160,watermark:true},
  {format_id:'clean-720',vcodec:'h264',height:720,watermark:false}
 ]);
 assert.equal(choice.format_id,'clean-720');
});

test('TikTok play_addr sources are eligible without explicit watermark labels',()=>{
 const chosen=chooseNoWatermarkFormat([
  {format_id:'download_addr-0',format_note:'Download video',vcodec:'h264',height:2160,tbr:5000},
  {format_id:'play_addr-0',format_note:'Play video',vcodec:'h264',height:720,tbr:1000},
  {format_id:'h264_1280p_2400-0',format_note:'Direct video',vcodec:'h264',height:1280,tbr:2400}
 ],'tiktok');
 assert.equal(chosen?.format_id,'h264_1280p_2400-0');
});
test('Never select known-watermarked TikTok download address',()=>{
 const chosen=chooseNoWatermarkFormat([
  {format_id:'download_addr-0',format_note:'Download video, watermarked',vcodec:'h264',height:2160},
  {format_id:'play_addr-0',format_note:'Play video',vcodec:'h264',height:1080}
 ],'tiktok');
 assert.equal(chosen?.format_id,'play_addr-0');
});
test('Do not mistake download_addr for playback even if called clean',()=>{
 assert.equal(chooseNoWatermarkFormat([{format_id:'download_addr-0',format_note:'No watermark',vcodec:'h264',height:1080}],'tiktok'),null);
});

test('real TikTok 720p bytevc1 bitrateInfo formats without notes are eligible',()=>{
 const actual=[
  {format_id:'bytevc1_720p_382963-0',format_note:'',height:720,vcodec:'h265',tbr:383},
  {format_id:'bytevc1_720p_382963-1',format_note:'',height:720,vcodec:'h265',tbr:383},
  {format_id:'h264_540p_899964-0',format_note:'',height:576,vcodec:'h264',tbr:900},
  {format_id:'bytevc1_540p_356081-0',format_note:'',height:576,vcodec:'h265',tbr:356}
 ];
 const selected=chooseNoWatermarkFormat(actual,'tiktok');
 assert.equal(selected?.format_id,'bytevc1_720p_382963-0');
});
test('watermarked bitrateInfo variants stay excluded',()=>{
 assert.equal(chooseNoWatermarkFormat([
   {format_id:'bytevc1_720p_382963-0',format_note:'watermarked',vcodec:'h264',height:720},
   {format_id:'h264_540p_899964-0',format_note:'',vcodec:'h264',height:576}
 ],'tiktok')?.format_id,'h264_540p_899964-0');
});
