import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';

test('preview JS parses and has one-tap Paste workflow',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const start=html.indexOf('<script>');
 const end=html.indexOf('</script>',start);
 assert.ok(start>=0&&end>start,'inline preview script');
 const js=html.slice(start+'<script>'.length,end);
 assert.doesNotThrow(()=>new Script(js));
 assert.ok(js.includes('navigator.clipboard?.readText'));
 assert.ok(js.includes('form.requestSubmit()'));
 assert.ok(html.includes('id="paste"'));
 assert.ok(html.includes('id="downloadBar"'));
 assert.ok(html.indexOf('id="downloadBar"')<html.indexOf('id="items"'));
 assert.ok(html.includes('position:sticky'));
 assert.ok(html.includes('Mặc định chuẩn bị ảnh để lưu vào ứng dụng Ảnh'));
 assert.ok(!html.includes('id="inspect"'));
 assert.ok(js.includes("input.addEventListener('input'"));
 assert.ok(js.includes('isInspecting=true'));
 assert.ok(js.includes('isInspecting=false'));
});

test('iPhone gallery share includes every checked photo and has no six-image cap',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const js=html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
 assert.match(js,/const batch=\[\.\.\.selectedImageIndices\]/);
 assert.match(js,/for\(const \[position,index\] of batch\.entries\(\)\)/);
 assert.doesNotMatch(js,/selectedImageIndices\.slice\(0,6\)/);
 assert.doesNotMatch(js,/nhóm tiếp theo|prepareNextPhotoBatch/);
 assert.match(js,/navigator\.share\(\{files:pendingShare\}\)/);
});
