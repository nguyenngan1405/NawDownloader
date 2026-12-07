// Public Instagram shortcode GraphQL metadata for photo and carousel previews.
// Does not use personal account cookies or persist remote credentials.
// Instagram periodically retires doc_id values: make it configurable.
const BASE='https://www.instagram.com';
const DOC_ID='27128499623469141';
const APP_ID='936619743392459';
function textValue(value){
  if(typeof value==='string')return value;
  if(Array.isArray(value))return value[0]||'';
  return '';
}
function mediaURL(media){
  const variants=media?.image_versions2?.candidates||media?.image_versions||[];
  const sorted=[...variants].sort((a,b)=>
   Number(b.width||0)*Number(b.height||0)-Number(a.width||0)*Number(a.height||0));
  const candidates=[...sorted.map(x=>x.url||x.src),media?.display_url,media?.displayUrl,media?.thumbnail_src];
  return candidates.find(s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}})||null;
}
export function normalizeInstagramGraphql(payload,code){
 const data=payload?.data||payload;
 const raw=data?.xdt_api__v1__media__shortcode__web_info?.items||
    data?.xdt_shortcode_media||data?.shortcode_media||data?.graphql?.shortcode_media;
 const post=Array.isArray(raw)?raw[0]:raw;
 if(!post||typeof post!=='object')return {ok:false,error:'INSTAGRAM_GRAPHQL_EMPTY'};
 const pcode=post.code||post.shortcode||post.post_shortcode;
 if(pcode&&pcode!==code)return {ok:false,error:'INSTAGRAM_GRAPHQL_MISMATCH'};
 const isCarousel=post.media_type===8||post.product_type==='carousel_container'||
   Array.isArray(post.carousel_media)||Array.isArray(post.edge_sidecar_to_children?.edges);
 const media=isCarousel
   ?post.carousel_media||post.edge_sidecar_to_children.edges.map(x=>x.node)
   :[post];
 if(!Array.isArray(media)||media.length===0)return {ok:false,error:'INSTAGRAM_GRAPHQL_EMPTY'};
 const items=[];
 for(const m of media.slice(0,40)){
   if(m.media_type===2||m.is_video===true)continue;
   const url=mediaURL(m);
   if(!url)return {ok:false,error:'INSTAGRAM_GRAPHQL_INCOMPLETE_ALBUM'};
   items.push({id:String(items.length+1),index:items.length+1,kind:'image',title:'Ảnh '+(items.length+1),
     thumbnail:url,width:Number(m.original_width||m.width)||null,
     height:Number(m.original_height||m.height)||null,watermarkVerified:false,downloadable:false});
 }
 // Do not claim full album if there are videos mixed with photos.
 if(!items.length)return {ok:false,error:'INSTAGRAM_GRAPHQL_NOT_PHOTO'};
 return {ok:true,platform:'instagram',detectedType:items.length===media.length?'image':'mixed',
  mediaCount:items.length,albumTotal:media.length,items,downloadReady:false,
  watermarkVerified:false,metadataSource:'public-graphql',
  message:items.length===media.length?
    'Đã tìm thấy danh sách ảnh từ metadata Instagram. Chưa xác minh nguồn không watermark.':
    'Bài đăng chứa cả ảnh và video; chỉ mới xem trước các ảnh trong album.'};
}
async function readJsonBounded(response,limit=2_000_000){
 const headerLength=Number(response.headers?.get?.('content-length')||0);
 if(headerLength>limit)return null;
 let total=0;const bytes=[];
 if(!response.body)return null;
 for await(const chunk of response.body){
  total+=chunk.length;
  if(total>limit)return null;
  bytes.push(Buffer.from(chunk));
 }
 try{return JSON.parse(Buffer.concat(bytes).toString('utf8'))}catch{return null}
}
export async function inspectInstagramGraphql(postUrl,fetcher=fetch,docId=process.env.INSTAGRAM_PUBLIC_POST_DOC_ID||DOC_ID){
 let u;try{u=new URL(postUrl)}catch{return {ok:false,error:'INSTAGRAM_INVALID_URL'}}
 if(u.protocol!=='https:'||!['www.instagram.com','instagram.com'].includes(u.hostname))
  return {ok:false,error:'INSTAGRAM_INVALID_URL'};
 const match=u.pathname.match(/^\/(?:p|reel|tv)\/([\w-]+)\/?$/);
 if(!match)return {ok:false,error:'INSTAGRAM_INVALID_URL'};
 const code=match[1];
 const ua='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';
 const baseHeaders={'user-agent':ua,accept:'text/html,application/json'};
 let csrf='';
 try{
  const bootstrap=await fetcher(BASE+'/',{method:'GET',redirect:'manual',signal:AbortSignal.timeout(9000),headers:baseHeaders});
  const cookies=bootstrap.headers?.get?.('set-cookie')||'';
  csrf=cookies.match(/(?:^|[;,\s])csrftoken=([^;,\s]+)/i)?.[1]||'';
 }catch{} // Guest endpoint may work even without a bootstrap cookie.
 if(!/^\d{8,25}$/.test(String(docId)))return {ok:false,error:'INSTAGRAM_GRAPHQL_DOC_ID_INVALID'};
 const variables={shortcode:code,'__relay_internal__pv__PolarisAIGMMediaWebLabelEnabledrelayprovider':false};
 const body=new URLSearchParams({doc_id:String(docId),variables:JSON.stringify(variables)});
 const headers={...baseHeaders,'content-type':'application/x-www-form-urlencoded','x-ig-app-id':APP_ID,
  'x-requested-with':'XMLHttpRequest',referer:BASE+'/p/'+code+'/'};
 if(csrf){headers['x-csrftoken']=csrf;headers.cookie='csrftoken='+csrf}
 const attempted=[];
 // Instagram has used both /graphql/query and /api/graphql in public web builds.
 // Try a bounded number of same-origin endpoints with one fixed media query.
 for(const path of ['/graphql/query','/api/graphql']){
  try{
   const response=await fetcher(BASE+path,{method:'POST',redirect:'manual',
     signal:AbortSignal.timeout(9000),headers,body:body.toString()});
   if(!response.ok){attempted.push({path,status:response.status});continue}
   const payload=await readJsonBounded(response);
   if(!payload){attempted.push({path,status:response.status,reason:'NON_JSON'});continue}
   if(Array.isArray(payload.errors)&&payload.errors.length){
     attempted.push({path,status:response.status,reason:'QUERY_REJECTED'});continue;
   }
   const result=normalizeInstagramGraphql(payload,code);
   if(result.ok)return result;
   attempted.push({path,status:response.status,reason:result.error||'EMPTY'});
  }catch{attempted.push({path,reason:'NETWORK_FAILED'})}
 }
 console.info('[Instagram public graphql]',JSON.stringify(attempted));
 const blocked=attempted.some(x=>x.status===401||x.status===403||x.status===429);
 return {ok:false,error:blocked?'INSTAGRAM_PUBLIC_SESSION_REQUIRED':'INSTAGRAM_GRAPHQL_NO_USABLE_METADATA'};
}
