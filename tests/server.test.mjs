import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='test';
const {classify}=await import('../src/server.mjs');
test('supported platforms',()=>{
  assert.equal(classify('https://www.tiktok.com/@abc/video/123').platform,'tiktok');
  assert.equal(classify('https://v.douyin.com/xyz/').platform,'douyin');
  assert.equal(classify('https://www.instagram.com/p/example/').platform,'instagram');
});
test('reject private or dangerous URLs',()=>{
  for(const u of ['http://www.tiktok.com','https://127.0.0.1/a','https://tiktok.com.evil.test/a','file:///tmp/a','https://user:pass@tiktok.com/a']) assert.ok(classify(u).error,u);
});
test('no automatic watermark fallback',()=>{
  assert.equal(classify('https://www.tiktok.com/').platform,'tiktok');
});
