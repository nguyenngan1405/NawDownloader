import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeFormats} from '../src/formats.mjs';

test('rank highest resolution then FPS and bitrate', ()=>{
 const list=summarizeFormats([
  {format_id:'low',vcodec:'h264',height:720,fps:30,tbr:800},
  {format_id:'high',vcodec:'h264',height:1080,fps:60,tbr:1800},
  {format_id:'audio',vcodec:'none',abr:128}
 ]);
 assert.deepEqual(list.map(x=>x.formatId),['high','low']);
 assert.equal(list[0].height,1080);
 assert.equal(list[0].watermarkStatus,'unverified');
 assert.equal(list[0].downloadable,false);
});
test('metadata alone never verifies watermark-free video',()=>{
 const list=summarizeFormats([{format_id:'download',vcodec:'h264',height:2160,format_note:'watermark free'}]);
 assert.equal(list[0].watermarkStatus,'marked_watermarked');
 assert.equal(list[0].downloadable,false);
});
test('reject implausible input shapes and ignore audio',()=>{
 assert.deepEqual(summarizeFormats(null),[]);
 assert.deepEqual(summarizeFormats([{vcodec:'none'}]),[]);
});
