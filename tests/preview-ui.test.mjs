import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
test('preview JS parses and has one-tap Paste workflow',async()=>{
 const html=await readFile(new URL('../public/preview.html',import.meta.url),'utf8');
 const match=html.match(/<script>([\\s\\S]*?)<\\/script>/i);
 assert.ok(match,'inline preview script');
 assert.doesNotThrow(()=>new Script(match[1]));
 assert.match(match[1],/navigator\\.clipboard\\?\\.readText/);
 assert.match(match[1],/form\\.requestSubmit\\(\\)/);
 assert.match(html,/id="paste"/);
});
