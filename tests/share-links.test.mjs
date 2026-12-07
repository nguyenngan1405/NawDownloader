import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveShareLink,classifySharePath} from '../src/share-links.mjs';
process.env.NODE_ENV='test';
const {classify}=await import('../src/server.mjs');
const redirect=(url)=>({status:302,headers:new Map([['location',url]])});
test('four fixture links accepted and classified',()=>{
 const urls=['https://vt.tiktok.com/ZSsTsgT8F/','https://vt.tiktok.com/ZSsTs4Vxn/',
   'https://v.douyin.com/8CN4JxKjr5s/','https://v.douyin.com/fLnDPAEAff0/'];
 assert.deepEqual(urls.map(u=>classify(u).platform),['tiktok','tiktok','douyin','douyin']);
});
test('resolve Douyin short links to video and note',async()=>{
 const video=await resolveShareLink('https://v.douyin.com/8CN4JxKjr5s/','douyin',async()=>redirect('https://www.douyin.com/video/123?utm=1'));
 assert.equal(video.detectedType,'video');
 assert.equal(video.url,'https://www.douyin.com/video/123');
 const photo=await resolveShareLink('https://v.douyin.com/fLnDPAEAff0/','douyin',async()=>redirect('https://www.douyin.com/note/456'));
 assert.equal(photo.detectedType,'image');
});
test('reject Douyin redirects to unsafe hosts',async()=>{
 for(const bad of ['http://www.douyin.com/note/456','https://douyin.com.evil.invalid/video/123','https://127.0.0.1/private']){
 const result=await resolveShareLink('https://v.douyin.com/x/','douyin',async()=>redirect(bad));
 assert.equal(result.error,'SHORT_LINK_UNSAFE_REDIRECT');
 }
});
test('Chinese Douyin copy-share text extracts URL',()=>{
 const text='3.00 复制打开抖音，看看【枕月的图文作品】 https://v.douyin.com/fLnDPAEAff0/ hBg:/ b@A.Gi';
 assert.equal(classify(text).platform,'douyin');
});
test('platform detection never claims known type for bare short link',()=>{
 assert.equal(classifySharePath('https://v.douyin.com/a','douyin'),'unknown');
});
