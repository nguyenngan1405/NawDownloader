import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDouyinPhotos} from '../src/douyin-photos.mjs';

function html(data){return '<script>window._ROUTER_DATA = '+JSON.stringify(data)+';</script>'}
test('one photo repeated across three hydration locations counts as one',()=>{
 const a={url_list:['https://p1.douyinpic.com/rose_a.jpg'],uri:'flower-one'};
 const b={url_list:['https://p2.douyinpic.com/rose_b.jpg'],uri:'flower-one'};
 const c={url_list:['https://p3.douyinpic.com/rose_c.jpg'],uri:'flower-one'};
 const payload={aweme_detail:{image_post_info:{images:[a]},images:[b]},
   loader:{recommended:{images:[c]}}};
 const result=parseDouyinPhotos(html(payload));
 assert.equal(result.length,1);
 assert.equal(result[0].url,'https://p1.douyinpic.com/rose_a.jpg');
});
test('do not merge distinct post images with images from unrelated hydration data',()=>{
 const post={image_post_info:{images:[
  {url_list:['https://p1.douyinpic.com/a.jpg'],uri:'first'},
  {url_list:['https://p1.douyinpic.com/b.jpg'],uri:'second'}
 ]}};
 const payload={aweme_detail:post,recommendations:[{images:[
  {url_list:['https://p1.douyinpic.com/other.jpg']},
  {url_list:['https://p1.douyinpic.com/other2.jpg']}
 ]}]};
 assert.deepEqual(parseDouyinPhotos(html(payload)).map(x=>x.url),[
  'https://p1.douyinpic.com/a.jpg','https://p1.douyinpic.com/b.jpg']);
});
test('deduplicate URL variants sharing one photo identity inside canonical array',()=>{
 const payload={aweme_detail:{image_post_info:{images:[
  {url_list:['https://p1.douyinpic.com/flower1.jpg'],uri:'same-photo'},
  {url_list:['https://p2.douyinpic.com/flower2.jpg'],uri:'same-photo'},
  {url_list:['https://p3.douyinpic.com/flower3.jpg'],uri:'same-photo'}
 ]}}};
 assert.equal(parseDouyinPhotos(html(payload)).length,1);
});
test('preserve real 15 photo album without artificial count cap',()=>{
 const photos=Array.from({length:15},(_,i)=>({
  url_list:['https://p1.douyinpic.com/photo'+(i+1)+'.jpg'],uri:'p'+(i+1)
 }));
 const payload={aweme_detail:{image_post_info:{images:photos}}};
 assert.equal(parseDouyinPhotos(html(payload)).length,15);
});

test('same Douyin CDN media path with different hosts, transforms and tokens appears once',()=>{
 const base='/tos-cn-i-5abcde-abcd/this-is-the-same-long-douyin-media-identity';
 const variants=[
  'https://p3.douyinpic.com'+base+'~tplv-image.image?token=one',
  'https://p6.douyinpic.com'+base+'~tplv-dy-aweme-images.image?token=two',
  'https://p9.douyinpic.com'+base+'~tplv-some-other.image?token=three'
 ];
 const payload={aweme_detail:{image_post_info:{images:variants.map(url=>({url_list:[url]}))}}};
 assert.equal(parseDouyinPhotos(html(payload)).length,1);
});

test('Douyin post source is downloadable while display-only image is not',()=>{
 const payload={aweme_detail:{image_post_info:{images:[
  {origin_image:{url_list:['https://p1.douyinpic.com/original.jpg']},display_image:{url_list:['https://p1.douyinpic.com/thumbnail.jpg']}},
  {display_image:{url_list:['https://p1.douyinpic.com/preview-only.jpg']}}
 ]}}};
 const photos=parseDouyinPhotos(html(payload));
 assert.equal(photos.length,2);
 assert.equal(photos[0].originalUrl,'https://p1.douyinpic.com/original.jpg');
 assert.equal(photos[0].originalSourceKind,'douyin-post-image');
 assert.equal(photos[1].originalUrl,undefined);
});
