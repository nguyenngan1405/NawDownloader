import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTikTokShortLink} from '../src/tiktok-redirect.mjs';
const redirect=(location)=>({status:302,headers:new Map([['location',location]])});
test('resolve short URL into video path and strip tracking query',async()=>{
 const fetcher=async()=>redirect('https://www.tiktok.com/@test/video/123?share_id=secret');
 const result=await expandTikTokShortLink('https://vt.tiktok.com/ZSsTpTc3p/',fetcher);
 assert.equal(result.ok,true);assert.equal(result.url,'https://www.tiktok.com/@test/video/123');
});
test('allow photo redirect',async()=>{
 const result=await expandTikTokShortLink('https://vm.tiktok.com/test',async()=>redirect('https://www.tiktok.com/@test/photo/456'));
 assert.equal(result.url,'https://www.tiktok.com/@test/photo/456');
});
test('reject redirect to untrusted host or HTTP',async()=>{
 for(const location of ['https://tiktok.com.evil.example/a','http://www.tiktok.com/a','https://127.0.0.1/a']){
  const result=await expandTikTokShortLink('https://vt.tiktok.com/x',async()=>redirect(location));
  assert.equal(result.error,'SHORT_LINK_UNSAFE_REDIRECT');
 }
});
test('preserve normal video URL',async()=>{
 const result=await expandTikTokShortLink('https://www.tiktok.com/@test/video/123');
 assert.equal(result.ok,true);assert.equal(result.shortLink,false);
});
