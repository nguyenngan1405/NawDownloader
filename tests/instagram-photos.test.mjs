import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInstagramPhotoHtml,inspectInstagramPhoto} from '../src/instagram-photos.mjs';
const script=x=>'<script type="application/json">'+JSON.stringify(x)+'</script>';
test('parse real album item URLs from nested sidecar and not cover alone',()=>{
 const data={xdt_shortcode_media:{edge_sidecar_to_children:{edges:[
 {node:{display_url:'https://cdn.example/1.jpg',is_video:false}},
 {node:{display_url:'https://cdn.example/2.jpg',is_video:false}}
 ]}}};
 assert.deepEqual(parseInstagramPhotoHtml(script(data)),['https://cdn.example/1.jpg','https://cdn.example/2.jpg']);
});
test('return preview-only image selection without download URL',async()=>{
 const html=script({shortcode_media:{is_video:false,display_url:'https://cdn.example/photo.jpg'}});
 const fake=async()=>({ok:true,body:(async function*(){yield Buffer.from(html)})()});
 const r=await inspectInstagramPhoto('https://www.instagram.com/p/Dgmyz3bhu1f/',fake);
 assert.equal(r.ok,true);
 assert.equal(r.detectedType,'image');
 assert.equal(r.items[0].downloadable,false);
 assert.equal(r.downloadReady,false);
});
test('empty public data must not invent image',async()=>{
 const fake=async()=>({ok:true,body:(async function*(){yield Buffer.from('<html></html>')})()});
 const r=await inspectInstagramPhoto('https://www.instagram.com/p/Dgmyz3bhu1f/',fake);
 assert.equal(r.ok,false);
 assert.equal(r.error,'INSTAGRAM_PHOTO_METADATA_UNAVAILABLE');
});

test('read Instagram JSON wrapped inside additionalDataLoaded script',()=>{
 const data={graphql:{shortcode_media:{edge_sidecar_to_children:{edges:[
  {node:{display_url:'https://cdn.example/a.jpg'}},
  {node:{display_url:'https://cdn.example/b.jpg'}}
 ]}}}};
 const html='<script>window.__additionalDataLoaded("/p/abc/", '+JSON.stringify(data)+');</script>';
 assert.deepEqual(parseInstagramPhotoHtml(html),['https://cdn.example/a.jpg','https://cdn.example/b.jpg']);
});
test('report restricted Instagram response rather than missing photo metadata',async()=>{
 const fake=async()=>({ok:false,status:403});
 const r=await inspectInstagramPhoto('https://www.instagram.com/p/Dgmyz3bhu1f/',fake);
 assert.equal(r.error,'INSTAGRAM_PUBLIC_ACCESS_RESTRICTED');
});
