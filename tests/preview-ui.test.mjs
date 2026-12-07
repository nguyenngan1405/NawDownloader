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
 assert.ok(!html.includes('id="inspect"'));
 assert.ok(js.includes("input.addEventListener('input'"));
 assert.ok(js.includes('isInspecting=true'));
 assert.ok(js.includes('isInspecting=false'));
});
