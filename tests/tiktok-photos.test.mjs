import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTikTokPhotoHtml} from '../src/tiktok-photos.mjs';

test('extract every photo in an imagePost from TikTok hydration JSON', () => {
  const payload={__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:{imagePost:{images:[
    {imageURL:{urlList:['https://p16.tiktokcdn.com/img1.jpeg']},imageWidth:1080,imageHeight:1440},
    {imageURL:{urlList:['https://p16.tiktokcdn.com/img2.jpeg']},imageWidth:1080,imageHeight:1440},
    {imageURL:{urlList:['https://p16.tiktokcdn.com/img3.jpeg']},imageWidth:1080,imageHeight:1440},
  ]}}}}}};
  const html='<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'+JSON.stringify(payload)+'</script>';
  const found=parseTikTokPhotoHtml(html);
  assert.equal(found.length,3);
  assert.equal(found[0].width,1080);
  assert.equal(found[1].url,'https://p16.tiktokcdn.com/img2.jpeg');
});

test('reject invalid and duplicated source image links', () => {
 const data={imagePost:{images:[
  {imageURL:{urlList:['javascript:alert(1)']}},
  {imageURL:{urlList:['https://cdn.example/1.jpeg']}},
  {imageURL:{urlList:['https://cdn.example/1.jpeg']}},
 ]}};
 const html='<script id="SIGI_STATE">'+JSON.stringify(data)+'</script>';
 assert.deepEqual(parseTikTokPhotoHtml(html),[{url:'https://cdn.example/1.jpeg',width:null,height:null,originalUrl:'https://cdn.example/1.jpeg',originalSourceKind:'imagePost.imageURL'}]);
});

test('missing JSON does not invent album photos',()=>assert.deepEqual(parseTikTokPhotoHtml('<html></html>'),[]));

test('displayImage-only photo never pretends to be a source image',()=>{
 const payload={imagePost:{images:[{displayImage:{urlList:['https://p16.tiktokcdn.com/thumb.jpg']},imageWidth:360,imageHeight:480}]}};
 const html='<script id="SIGI_STATE">'+JSON.stringify(payload)+'</script>';
 const [photo]=parseTikTokPhotoHtml(html);
 assert.equal(photo.url,'https://p16.tiktokcdn.com/thumb.jpg');
 assert.equal(photo.originalUrl,undefined);
});
