import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInstagramGraphql,inspectInstagramGraphql} from '../src/instagram-graphql.mjs';
const makeImage=(n)=>({media_type:1,image_versions2:{candidates:[
 {width:240,height:320,url:'https://cdn.example/thumb'+n+'.jpg'},
 {width:1080,height:1440,url:'https://cdn.example/full'+n+'.jpg'}]}});
const payload={data:{xdt_api__v1__media__shortcode__web_info:{items:[{
 code:'DgnT7I8IMSu',media_type:8,carousel_media:[makeImage(1),makeImage(2),makeImage(3)]
}]}}};
test('public GraphQL returns each carousel image in order at best resolution',()=>{
 const res=normalizeInstagramGraphql(payload,'DgnT7I8IMSu');
 assert.equal(res.ok,true);
 assert.equal(res.mediaCount,3);
 assert.equal(res.albumTotal,3);
 assert.deepEqual(res.items.map(x=>x.thumbnail),[
 'https://cdn.example/full1.jpg','https://cdn.example/full2.jpg','https://cdn.example/full3.jpg']);
 assert.equal(res.items.every(x=>x.downloadable===false),true);
});
test('reject incomplete album instead of showing only a cover',()=>{
 const partial=structuredClone(payload);
 partial.data.xdt_api__v1__media__shortcode__web_info.items[0].carousel_media[1]={media_type:1};
 assert.equal(normalizeInstagramGraphql(partial,'DgnT7I8IMSu').error,'INSTAGRAM_GRAPHQL_INCOMPLETE_ALBUM');
});
test('GraphQL fetch passes shortcode and respects canonical fixed endpoint',async()=>{
 const called=[];
 const fake=async(url,args)=>{
   called.push({url,args});
   if(args.method==='GET')return {ok:true,headers:{get:()=> 'csrftoken=guesttoken; Path=/; SameSite=Lax'}};
   return {ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from(JSON.stringify(payload))})()};
 };
 const result=await inspectInstagramGraphql('https://www.instagram.com/p/DgnT7I8IMSu/',fake);
 assert.equal(result.ok,true);
 assert.equal(called[1].url,'https://www.instagram.com/graphql/query');
 const params=new URLSearchParams(called[1].args.body);
 assert.equal(JSON.parse(params.get('variables')).shortcode,'DgnT7I8IMSu');
 assert.equal(called[1].args.headers.cookie,'csrftoken=guesttoken');
});
test('reject GraphQL server errors without pretending media is available',async()=>{
 const fake=async(url,args)=>args.method==='GET'
  ?{ok:true,headers:{get:()=>null}}
  :{ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from('{"errors":[{"message":"execution error"}],"data":null}')})()};
 const r=await inspectInstagramGraphql('https://www.instagram.com/p/DgnT7I8IMSu/',fake);
 assert.equal(r.error,'INSTAGRAM_GRAPHQL_NO_USABLE_METADATA');
});
test('reject photo URL from mismatched shortcode',()=>{
 const other=structuredClone(payload);
 other.data.xdt_api__v1__media__shortcode__web_info.items[0].code='DIFFERENT';
 assert.equal(normalizeInstagramGraphql(other,'DgnT7I8IMSu').error,'INSTAGRAM_GRAPHQL_MISMATCH');
});

test('fallback to /api/graphql when legacy endpoint returns HTML',async()=>{
 const calls=[];
 const fake=async(url,req)=>{
  calls.push(url);
  if(req.method==='GET')return {ok:true,headers:{get:()=>null}};
  if(url.endsWith('/graphql/query'))return {ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from('<html>blocked</html>')})()};
  return {ok:true,headers:{get:()=>null},body:(async function*(){yield Buffer.from(JSON.stringify(payload))})()};
 };
 const result=await inspectInstagramGraphql('https://www.instagram.com/p/DgnT7I8IMSu/',fake);
 assert.equal(result.ok,true);
 assert.equal(calls.at(-1),'https://www.instagram.com/api/graphql');
});

test('anonymous GraphQL HTTP 401 yields actionable upstream restriction',async()=>{
 const fake=async(url,req)=>{
  if(req.method==='GET')return {ok:true,headers:{get:()=>null}};
  if(url.endsWith('/graphql/query'))return {ok:false,status:401};
  return {ok:true,headers:{get:()=>null},
    body:(async function*(){yield Buffer.from('<!doctype html>Not available</html>')})()};
 };
 const r=await inspectInstagramGraphql('https://www.instagram.com/p/DgnT7I8IMSu/',fake);
 assert.equal(r.error,'INSTAGRAM_PUBLIC_SESSION_REQUIRED');
});
