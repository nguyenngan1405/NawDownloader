import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDouyinShareMetadata,extractBalancedJson} from '../src/douyin-share.mjs';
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
