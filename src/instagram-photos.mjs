import {inspectInstagramGraphql} from './instagram-graphql.mjs';
// Public Instagram photo metadata parser, preview-only. Never use a post cover
// as a substitute for a carousel or imply verified watermark-free originals.
function imageUrl(obj){
 const versions=[...(obj?.image_versions2?.candidates||[]),...(obj?.image_versions||[])];
 const largest=versions.filter(x=>x&&typeof x==='object').sort((a,b)=>
   (Number(b.width)||0)*(Number(b.height)||0)-(Number(a.width)||0)*(Number(a.height)||0));
 const candidates=[obj?.display_url,obj?.displayUrl,...largest.map(v=>v.url||v.src),
   obj?.image?.url,obj?.thumbnail_src];
 return candidates.find(x=>{
  if(typeof x!=='string')return false;
  try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}
 })||null;
}
function collectMedia(root){
 const found=[];const seen=new WeakSet();let carouselDetected=false;
 const add=(node)=>{
  if(!node||typeof node!=='object')return;
  const imgs=node.edge_sidecar_to_children?.edges?.map(x=>x.node)||
  node.carousel_media||node.carouselMedia||node.carousel_media?.items||node.carousel_media?.edges?.map(x=>x.node);
  if(Array.isArray(imgs)&&imgs.length){carouselDetected=true;
   for(const img of imgs.slice(0,40)){
    if(img?.is_video===true||img?.media_type===2)continue;
    const url=imageUrl(img);
    if(url&&!found.includes(url))found.push(url);
   }
   return true;
  }
  return false;
 };
 function walk(obj,depth=0){
  // Instagram often stores post JSON as a string inside an otherwise valid
  // hydration JSON object. Parse only likely media JSON, without evaluating JS.
  if(typeof obj==='string'&&obj.length<1_800_000&&/shortcode_media|carousel_media|image_versions2|edge_sidecar_to_children/.test(obj)){
   const trimmed=obj.trim();
   if(trimmed.startsWith('{')||trimmed.startsWith('[')){
    try{walk(JSON.parse(trimmed),depth+1)}catch{}
   }
   return;
  }
  if(!obj||typeof obj!=='object'||depth>25||seen.has(obj))return;
  seen.add(obj);
  if(add(obj))return;
  if(obj?.shortcode_media||obj?.xdt_shortcode_media){
   const item=obj.shortcode_media||obj.xdt_shortcode_media;
   if(!add(item)&&item?.is_video!==true&&item?.media_type!==2){
    const url=imageUrl(item);if(url&&!found.includes(url))found.push(url);
   }
  }
  if(Array.isArray(obj)){for(const child of obj.slice(0,100))walk(child,depth+1)}
  else for(const [key,child] of Object.entries(obj).slice(0,250)){
   if(['comments','edges','followers','user','users'].includes(key))continue;
   walk(child,depth+1);
  }
 }
 walk(root);
 return {urls:found.slice(0,40),carouselDetected};
}
// Decode JSON objects embedded in scripts without evaluating JavaScript.
function balancedJsonAt(text,start){
 if(start<0||!['{','['].includes(text[start]))return null;
 const stack=[];let quoted=false,escape=false;
 for(let i=start;i<Math.min(text.length,start+1_800_000);i++){
  const ch=text[i];
  if(quoted){if(escape)escape=false;else if(ch==='\\')escape=true;else if(ch==='"')quoted=false;continue}
  if(ch==='"'){quoted=true;continue}
  if(ch==='{'||ch==='[')stack.push(ch);
  else if(ch==='}'||ch===']'){
   const open=stack.pop();
   if((ch==='}'&&open!=='{')||(ch===']'&&open!=='['))return null;
   if(!stack.length){try{return JSON.parse(text.slice(start,i+1))}catch{return null}}
  }
 }
 return null;
}
export function parseEmbeddedInstagramPayloads(html){
 const results=[];
 // Modern Instagram embeds a post object inside arrays, escaped payloads or
 // JavaScript bootstrap calls, not necessarily as a whole JSON script.
 for(const key of ['"xdt_shortcode_media"','"shortcode_media"','"carousel_media"','"edge_sidecar_to_children"']){
  let pos=0;
  for(let n=0;n<30;n++){
   const at=html.indexOf(key,pos);if(at<0)break;pos=at+key.length;
   const colon=html.indexOf(':',pos);if(colon<0||colon-pos>8)continue;
   let begin=colon+1;while(/\s/.test(html[begin]||'')&&begin-colon<10)begin++;
   const data=balancedJsonAt(html,begin);
   if(data!==null){
    if(key==='"edge_sidecar_to_children"')results.push({shortcode_media:{edge_sidecar_to_children:data}});
    else if(key==='"carousel_media"')results.push({shortcode_media:{carousel_media:data}});
    else results.push({[key.slice(1,-1)]:data});
   }
  }
 }
 for(const mark of ['window.__additionalDataLoaded(', 'window._sharedData =']){
  const at=html.indexOf(mark);if(at<0)continue;
  const begin=html.indexOf('{',at+mark.length);
  const data=balancedJsonAt(html,begin);
  if(data!==null)results.push(data);
 }
 return results;
}
export function parseInstagramPhotoHtml(html){
 const blobs=[];
 const scripts=html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi)||[];
 for(const tag of scripts.slice(0,160)){
  const raw=tag.replace(/^<script[^>]*>/i,'').replace(/<\/script>$/i,'').trim().replace(/^for\s*\(\s*;;\s*\)\s*;/,'');
  if(!raw||raw.length>2_000_000)continue;
  for(const candidate of [raw,raw.startsWith('window._sharedData =')?raw.slice(raw.indexOf('=')+1).replace(/;\s*$/,''):null]){
   if(!candidate)continue;
   try{blobs.push(JSON.parse(candidate));break}catch{}
  }
 }
 let best=[];
 blobs.push(...parseEmbeddedInstagramPayloads(html));
 for(const blob of blobs){
   const result=collectMedia(blob);
   if(result.urls.length>best.length)best=result.urls;
 }
 return best;
}
export async function inspectInstagramPhoto(url,fetcher=fetch){
 const u=new URL(url);
 if(!['instagram.com','www.instagram.com'].includes(u.hostname)||!/^\/p\/[\w-]+\/?$/.test(u.pathname))
  return {ok:false,platform:'instagram',error:'INSTAGRAM_PHOTO_URL_UNSUPPORTED'};
 const graphql=await inspectInstagramGraphql(u.origin+u.pathname,fetcher);
 if(graphql.ok)return graphql;
 const endpoint=u.origin+u.pathname;
 const diagnostics=[{source:'graphql',error:graphql.error||'UNKNOWN'}];
 for(const variant of [endpoint,endpoint.replace(/\/$/,'')+'/embed/captioned/']){
  try{
   const response=await fetcher(variant,{redirect:'manual',signal:AbortSignal.timeout(12000),
     headers:{accept:'text/html','user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'}});
   if(!response.ok){diagnostics.push({source:variant.includes('/embed/')?'embed':'post',http:response.status});continue}
   const chunks=[];let bytes=0;
   for await(const c of response.body){bytes+=c.length;if(bytes>2_000_000)break;chunks.push(Buffer.from(c))}
   if(bytes>2_000_000){diagnostics.push({source:variant.includes('/embed/')?'embed':'post',error:'RESPONSE_TOO_LARGE'});continue}
   const html=Buffer.concat(chunks).toString('utf8');
   const found=parseInstagramPhotoHtml(html);
   diagnostics.push({source:variant.includes('/embed/')?'embed':'post',http:response.status,bytes,hasMediaKeys:/shortcode_media|carousel_media|edge_sidecar_to_children|image_versions2/.test(html),images:found.length});
   if(found.length)return {ok:true,platform:'instagram',detectedType:'image',
    mediaCount:found.length,downloadReady:false,watermarkVerified:false,
    items:found.map((src,i)=>({id:String(i+1),index:i+1,kind:'image',title:'Ảnh '+(i+1),
      thumbnail:src,watermarkVerified:false,downloadable:false})),
    message:'Tìm thấy ảnh trong metadata công khai. Chưa xác minh được toàn bộ album hoặc nguồn không watermark.'};
  }catch{diagnostics.push({source:variant.includes('/embed/')?'embed':'post',error:'NETWORK_OR_PARSE_FAILED'})}
 }
 console.info('[Instagram photo diagnostic]',JSON.stringify(diagnostics));
 const pageDiagnostics=diagnostics.filter(x=>x.source==='post'||x.source==='embed');
 const accessDenied=graphql.error==='INSTAGRAM_PUBLIC_SESSION_REQUIRED'||
   (pageDiagnostics.length>0&&pageDiagnostics.every(x=>x.http===401||x.http===403||x.http===429));
 return {ok:false,platform:'instagram',detectedType:'unknown',error:accessDenied?'INSTAGRAM_PUBLIC_ACCESS_RESTRICTED':'INSTAGRAM_PHOTO_METADATA_UNAVAILABLE',
   message:accessDenied?'Instagram không cung cấp dữ liệu ảnh cho phiên truy cập ẩn danh của Render (GraphQL bị hạn chế). Không thay ảnh bìa cho album.':'Đây có thể là bài ảnh Instagram nhưng máy chủ chưa lấy được metadata ảnh. Không thay ảnh bìa cho album.'};
}
