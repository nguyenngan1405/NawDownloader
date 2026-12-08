// Read Douyin's public mobile share-page embedded metadata. No login or cookies.
// Results remain preview-only until an original watermark-free file is verified.
import {parseDouyinPhotos} from './douyin-photos.mjs';
const hosts=new Set(['www.iesdouyin.com','iesdouyin.com']);
export function extractBalancedJson(source,marker){
 const start=source.indexOf(marker);if(start<0)return null;
 const offset=source.indexOf('{',start+marker.length);if(offset<0)return null;
 let depth=0,inString=false,escaped=false;
 for(let i=offset;i<Math.min(source.length,offset+3_000_000);i++){
   const ch=source[i];
   if(inString){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')inString=false;continue}
   if(ch==='"'){inString=true;continue}
   if(ch==='{')depth++;
   if(ch==='}'&&--depth===0){try{return JSON.parse(source.slice(offset,i+1))}catch{return null}}
 }
 return null;
}
function imageUrl(value){
 const choices=[value?.url_list,value?.urlList,value?.uri,value?.url,value?.cover?.url_list];
 for(const candidate of choices){
   const list=Array.isArray(candidate)?candidate:[candidate];
   for(const s of list)if(typeof s==='string'&&s.startsWith('https://'))return s;
 }
 return null;
}
function findAweme(root,depth=0,seen=new Set()){
 if(!root||typeof root!=='object'||depth>22||seen.has(root))return null;
 seen.add(root);
 if(root.video && (root.aweme_id || root.awemeId || root.desc))return root;
 if(Array.isArray(root)){for(const child of root.slice(0,100)){const found=findAweme(child,depth+1,seen);if(found)return found}}
 else{for(const [k,child] of Object.entries(root).slice(0,180)){
   if(k==='comments'||k==='statistics')continue;
   const found=findAweme(child,depth+1,seen);if(found)return found;
 }}
 return null;
}
// Extract only playback URLs, never download_addr URLs that may contain a logo.
// This is separate from the preview (thumbnail) URL. Keep URLs server-side.
export function parseDouyinPlaybackSources(html){
 const roots=[extractBalancedJson(html,'window._ROUTER_DATA'),extractBalancedJson(html,'_ROUTER_DATA')];
 const m=html.match(/<script[^>]*id=["']RENDER_DATA["'][^>]*>([\s\S]*?)<\/script>/i);
 if(m)for(const raw of [m[1],(()=>{try{return decodeURIComponent(m[1])}catch{return ''}})()]){
  try{roots.push(JSON.parse(raw));break}catch{}
 }
 for(const root of roots){
  const aweme=findAweme(root);if(!aweme?.video)continue;
  const v=aweme.video;
  const play=[v.play_addr_h264,v.play_addr_265,v.play_addr,v.play_addr_lowbr,
    ...(Array.isArray(v.bit_rate)?v.bit_rate.map(x=>x.play_addr):[]),
    ...(Array.isArray(v.bitRate)?v.bitRate.map(x=>x.playAddr):[])];
  const found=[];
  for(const p of play){
   for(const item of [...(p?.url_list||[]),...(p?.urlList||[])]){
    if(typeof item!=='string')continue;
    try{const u=new URL(item);if(u.protocol==='https:'&&!u.username&&!u.password&&!found.includes(u.href))found.push(u.href)}catch{}
   }
  }
  return found;
 }
 return [];
}
export function parseDouyinShareMetadata(html,postType='video'){
 const candidates=[
   extractBalancedJson(html,'window._ROUTER_DATA'),
   extractBalancedJson(html,'_ROUTER_DATA'),
 ];
 const renderMatch=html.match(/<script[^>]*id=["']RENDER_DATA["'][^>]*>([\s\S]*?)<\/script>/i);
 if(renderMatch){
   for(const x of [renderMatch[1],(()=>{try{return decodeURIComponent(renderMatch[1])}catch{return ''}})()]){try{candidates.push(JSON.parse(x));break}catch{}}
 }
 const images=parseDouyinPhotos(html);
 if(images.length)return {ok:true,platform:'douyin',detectedType:'image',mediaCount:images.length,downloadReady:false,watermarkVerified:false,
   items:images.map((x,i)=>({id:String(i+1),index:i+1,kind:'image',title:'Ảnh '+(i+1),thumbnail:x.url,watermarkVerified:false,downloadable:!!x.originalUrl,...(x.originalUrl?{originalUrl:x.originalUrl,originalSourceKind:x.originalSourceKind}:{})}))};
 for(const root of candidates){
   const aweme=findAweme(root);
   if(!aweme)continue;
   const cover=imageUrl(aweme.video?.cover)||imageUrl(aweme.video?.origin_cover)||imageUrl(aweme.video?.dynamic_cover);
   const h=Number(aweme.video?.height)||null;
   return {ok:true,platform:'douyin',detectedType:postType==='image'?'image':'video',
     mediaCount:1,downloadReady:false,watermarkVerified:false,
     items:[{id:String(aweme.aweme_id||aweme.awemeId||'1'),index:1,kind:'video',
       title:String(aweme.desc||'Video Douyin').slice(0,180),thumbnail:cover,highestAvailableHeight:h,
       watermarkVerified:false,downloadable:false,playbackSourceAvailable:parseDouyinPlaybackSources(html).length>0,formats:[]}],
     message:'Đã nhận diện video Douyin từ trang chia sẻ. Có thể thử tải từ nguồn phát gốc nếu truy cập được; không dùng bản download_addr có thể có watermark.'};
 }
 return {ok:false,error:'DOUYIN_SHARE_METADATA_UNAVAILABLE',detectedType:postType,
   message:'Trang chia sẻ Douyin không cung cấp metadata media đầy đủ.'};
}
export async function inspectDouyinSharePage(url,postType='video',fetcher=fetch){
 const u=new URL(url);
 const match=u.pathname.match(/\/(?:video|note|slides|image|photo)\/(\d{8,25})/);
 if(!match)return {ok:false,error:'DOUYIN_ID_MISSING',detectedType:postType};
 const kind=postType==='image'?'note':'video';
 // Douyin slides have a separate mobile page that sometimes contains the real image data.
 const paths=postType==='image'?['slides','note']:['video'];
 const baseHeaders={
  'user-agent':'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
  accept:'text/html,application/xhtml+xml','accept-language':'zh-CN,zh;q=0.9'
 };
 const read=async resp=>{
   if(Number(resp.headers.get('content-length')||0)>3_000_000)return null;
   const chunks=[];let total=0;
   for await(const chunk of resp.body){total+=chunk.length;if(total>3_000_000)return null;chunks.push(Buffer.from(chunk))}
   return Buffer.concat(chunks).toString('utf8');
 };
 const failures=[];
 for(const path of paths){
   const endpoint=new URL('https://www.iesdouyin.com/share/'+path+'/'+match[1]+'/');
   if(!hosts.has(endpoint.hostname))return {ok:false,error:'UNTRUSTED_HOST'};
   try{
     const response=await fetcher(endpoint.href,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:baseHeaders});
     if(!response.ok){failures.push(path+':HTTP_'+response.status);continue}
     let html=await read(response);
     if(html===null){failures.push(path+':TOO_LARGE');continue}
     let result=parseDouyinShareMetadata(html,postType);
     if(result.ok&&postType==='image'&&!(result.items||[]).every(item=>item.kind==='image'))result={ok:false,error:'NOT_IMAGE_ALBUM'};
     const setCookie=response.headers.get('set-cookie')||'';
     const sessionCookie=setCookie.match(/(?:^|[;,]\s*)(ttwid=[^;\s,]+)/i)?.[1];
     if(!result.ok&&sessionCookie){
       const retry=await fetcher(endpoint.href,{redirect:'manual',signal:AbortSignal.timeout(12000),
         headers:{...baseHeaders,cookie:sessionCookie}});
       if(retry.ok){
         const text=await read(retry);
         if(text!==null){
           html=text;result=parseDouyinShareMetadata(html,postType);
           if(result.ok&&postType==='image'&&!(result.items||[]).every(item=>item.kind==='image'))result={ok:false,error:'NOT_IMAGE_ALBUM'};
         }
       }
     }
     if(result.ok)return {...result,metadataSource:'share-'+path};
     failures.push(path+':'+(result.error||'MISSING_METADATA'));
     console.info('[Douyin photo sources]',path,JSON.stringify({
       hasRouter:html.includes('_ROUTER_DATA'),hasImages:html.includes('image_post_info'),
       hasVideoInfo:html.includes('videoInfoRes'),htmlBytes:Buffer.byteLength(html)}));
   }catch{failures.push(path+':NETWORK_FAILED')}
 }
 return {ok:false,error:'DOUYIN_SHARE_METADATA_UNAVAILABLE',detectedType:postType,
   message:'Các trang chia sẻ Douyin không trả danh sách ảnh trong dữ liệu truy cập được.',
   sourcesChecked:paths,sourceResults:failures};
}
