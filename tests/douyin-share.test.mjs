import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDouyinShareMetadata,extractBalancedJson,inspectDouyinSharePage,parseDouyinPlaybackSources} from '../src/douyin-share.mjs';
import {parseDouyinPhotos} from '../src/douyin-photos.mjs';
test('parse embedded router data with nested braces',()=>{
 const obj={loaderData:{video:{videoInfoRes:{item_list:[{aweme_id:'7714307591388528049',desc:'Dog video',
    video:{height:1080,cover:{url_list:['https://example.com/thumb.jpg']}}}]}}}};
 const html='<script>window._ROUTER_DATA = '+JSON.stringify(obj)+';</script>';
 assert.deepEqual(extractBalancedJson(html,'window._ROUTER_DATA'),obj);
 const meta=parseDouyinShareMetadata(html);
 assert.equal(meta.ok,true);
 assert.equal(meta.items[0].highestAvailableHeight,1080);
 assert.equal(meta.items[0].watermarkVerified,false);
 assert.equal(meta.items[0].downloadable,false);
});
test('Douyin slideshow recognizes note image list in router data',()=>{
 const data={loaderData:{noteInfo:{image_post_info:{images:[
  {image_url:{url_list:['https://example.com/a.jpeg']}},
  {image_url:{url_list:['https://example.com/b.jpeg']}}
 ]}}}};
 const html='<script>window._ROUTER_DATA = '+JSON.stringify(data)+';</script>';
 const photos=parseDouyinPhotos(html);
 assert.equal(photos.length,2);
 assert.equal(photos[1].url,'https://example.com/b.jpeg');
});
test('invalid data cannot create fake media',()=>{
 assert.equal(parseDouyinShareMetadata('<html></html>').ok,false);
});

test('slideshow fallback tries slides first and returns all images',async()=>{
 const visited=[];
 const html='<script>window._ROUTER_DATA = '+JSON.stringify({item:{image_post_info:{images:[
   {image_url:{url_list:['https://example.com/one.jpg']}},
   {image_url:{url_list:['https://example.com/two.jpg']}},
 ]}}})+';</script>';
 const fetcher=async u=>{
   visited.push(u);
   return {ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from(html)})()};
 };
 const result=await inspectDouyinSharePage('https://www.douyin.com/note/7714307591388528049','image',fetcher);
 assert.equal(result.ok,true);
 assert.equal(result.mediaCount,2);
 assert.equal(result.metadataSource,'share-slides');
 assert.equal(result.items[0].downloadable,true);
 assert.equal(result.items[0].originalSourceKind,'douyin-post-image');
 assert.equal(visited.length,1);
});
test('photo route never reports video cover as a photo album',async()=>{
 const visited=[];
 const html='<script>window._ROUTER_DATA = '+JSON.stringify({item:{
   aweme_id:'7714307591388528049',video:{height:1080,cover:{url_list:['https://example.com/cover.jpeg']}}
 }})+';</script>';
 const fetcher=async u=>{
   visited.push(u);
   return {ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from(html)})()};
 };
 const result=await inspectDouyinSharePage('https://www.douyin.com/note/7714307591388528049','image',fetcher);
 assert.equal(result.ok,false);
 assert.deepEqual(result.sourcesChecked,['slides','note']);
 assert.equal(visited.length,2);
});

test('Douyin playback sources exclude download_addr and avoid cover URLs',()=>{
 const data={item:{aweme_id:'7714307591388528049',video:{
  cover:{url_list:['https://p.douyinpic.com/cover.jpeg']},
  download_addr:{url_list:['https://v.douyinvod.com/watermarked.mp4']},
  play_addr:{url_list:['https://v.douyinvod.com/clean.mp4']}
 }}};
 const html='<script>window._ROUTER_DATA = '+JSON.stringify(data)+';</script>';
 assert.deepEqual(parseDouyinPlaybackSources(html),['https://v.douyinvod.com/clean.mp4']);
 assert.equal(parseDouyinShareMetadata(html).items[0].playbackSourceAvailable,true);
});
test('Douyin preview-only cannot become a playable video',()=>{
 const data={item:{aweme_id:'7714307591388528049',video:{cover:{url_list:['https://p.douyinpic.com/cover.jpeg']}}}};
 const html='<script>window._ROUTER_DATA = '+JSON.stringify(data)+';</script>';
 assert.deepEqual(parseDouyinPlaybackSources(html),[]);
 assert.equal(parseDouyinShareMetadata(html).items[0].playbackSourceAvailable,false);
});
