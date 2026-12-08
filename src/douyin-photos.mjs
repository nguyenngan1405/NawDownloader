// Metadata-only Douyin slideshow inspection. No API tokens or login cookies.
const LIMIT=3_000_000;
const isHttps=s=>{try{const u=new URL(s);return u.protocol==='https:'}catch{return false}};
function mediaIdentityFromUrl(raw){
 try{
   const u=new URL(raw);
   // Douyin CDNs commonly deliver the same image on different hosts and
   // transformations, e.g. /image-id~tplv-*.image?signed-query.
   const path=u.pathname.split('~tplv-')[0];
   const basename=path.split('/').at(-1)||'';
   const trusted=/(^|\.)(douyinpic\.com|douyincdn\.com|douyincdn\.cn|byteimg\.com|snssdk\.com)$/i.test(u.hostname);
   if(trusted&&path.length>28&&basename.length>16)return 'douyin-path:'+path;
 }catch{}
 return null;
}
export function parseDouyinPhotos(html){
 const candidate=[];
 const anchor=html.indexOf('window._ROUTER_DATA');
 if(anchor>=0){
   const start=html.indexOf('{',anchor);
   let depth=0,quoted=false,escaped=false;
   for(let i=start;i>=0&&i<Math.min(html.length,start+2_500_000);i++){
     const ch=html[i];if(quoted){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')quoted=false;continue}
     if(ch==='"'){quoted=true;continue}
     if(ch==='{')depth++;
     if(ch==='}'&&--depth===0){try{candidate.push(JSON.parse(html.slice(start,i+1)))}catch{};break}
   }
 }
 const regexes=[
  /<script[^>]*id=["']RENDER_DATA["'][^>]*>([\s\S]*?)<\/script>/ig,
  /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/ig,
  /_ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*;<\/script>/ig
 ];
 for(const regex of regexes){
   const m=regex.exec(html);if(!m)continue;
   for(const raw of [m[1],(()=>{try{return decodeURIComponent(m[1])}catch{return m[1]}})()]){
     try{candidate.push(JSON.parse(raw));break}catch{}
   }
 }
 // An album has ONE ordered image collection. The same Douyin photo is often
 // repeated in hydration as images, image_list, and image_post_info.images with
 // different CDN URLs. Merging all occurrences creates false extra photos.
 const seen=new Set(),collections=[];
 const gather=(node,level=0)=>{
   if(!node||typeof node!=='object'||level>25||seen.has(node))return;
   seen.add(node);
   const options=[
     ['image_post_info.images',node.image_post_info?.images,5],
     ['imagePost.images',node.imagePost?.images,5],
     ['aweme.images',node.images,4],
     ['image_list',node.image_list,3],
   ];
   for(const [source,list,score] of options){
     if(!Array.isArray(list)||!list.length||list.length>1000)continue;
     const images=[];
     for(const img of list){
       if(!img||typeof img!=='object')continue;
       const sourceLists=[img.origin_image?.url_list,img.origin_image?.urlList,img.originImage?.urlList,img.originImage?.url_list,
         img.url_list,img.urlList,img.url?.url_list,img.imageURL?.urlList,
         img.image_url?.url_list,img.image_url?.urlList,img.imageUrl?.urlList,img.imageUrl?.url_list];
       const source=sourceLists.flatMap(x=>Array.isArray(x)?x:[]).find(isHttps);
       const previews=[img.display_image?.url_list,img.display_image?.urlList,
         img.download_url?.url_list].flatMap(x=>Array.isArray(x)?x:[]);
       const link=source||previews.find(isHttps);
       if(!link)continue;
       const identity=[img.uri,img.image_id,img.imageId,img.origin_image?.uri,
         img.display_image?.uri,img.imageURL?.uri,img.url?.uri]
         .find(x=>typeof x==='string'&&x.length>0);
       images.push({url:link,identity:identity||null,
         ...(source&&source!=='undefined'?{originalUrl:source,originalSourceKind:'douyin-post-image'}:{})});
     }
     if(images.length)collections.push({source,score,images});
   }
   if(Array.isArray(node)){for(const v of node.slice(0,90))gather(v,level+1)}
   else{for(const [k,v] of Object.entries(node).slice(0,200)){
     if(k==='comments'||k==='statistics')continue;
     gather(v,level+1);
   }}
 };
 candidate.forEach(x=>gather(x));
 if(!collections.length)return [];
 // Prefer post-specific image arrays, not a sum of embedded recommendations.
 // Among equivalent sources choose the collection with most complete entries.
 collections.sort((a,b)=>b.score-a.score||b.images.length-a.images.length);
 const selected=collections[0].images;
 const unique=[],ids=new Set(),urls=new Set();
 for(const photo of selected){
   const key=photo.identity||mediaIdentityFromUrl(photo.url);
   if((key&&ids.has(key))||urls.has(photo.url))continue;
   if(key)ids.add(key);
   urls.add(photo.url);
   unique.push({...photo});
 }
 return unique;
}
export async function inspectDouyinPhotos(url){
 let u;try{u=new URL(url)}catch{return {ok:false,error:'INVALID_URL'}}
 if(u.protocol!=='https:'||!['www.douyin.com','douyin.com','iesdouyin.com','www.iesdouyin.com'].includes(u.hostname))return {ok:false,error:'UNSUPPORTED_URL'};
 let response,html='';
 try{
   response=await fetch(u.origin+u.pathname,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'accept':'text/html','user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'}});
   if(!response.ok)return {ok:false,error:'DOUYIN_PAGE_RESTRICTED',detectedType:'image',message:'Douyin không cung cấp trang dữ liệu công khai.'};
   if(Number(response.headers.get('content-length')||0)>LIMIT)return {ok:false,error:'RESPONSE_TOO_LARGE',detectedType:'image'};
   const reader=response.body?.getReader();if(!reader)return {ok:false,error:'EMPTY_RESPONSE',detectedType:'image'};
   let size=0;const dec=new TextDecoder();
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMIT){await reader.cancel();return {ok:false,error:'RESPONSE_TOO_LARGE',detectedType:'image'}}html+=dec.decode(value,{stream:true})}
   html+=dec.decode();
 }catch{return {ok:false,error:'DOUYIN_PAGE_UNAVAILABLE',detectedType:'image'}}
 const images=parseDouyinPhotos(html);
 if(!images.length)return {ok:false,error:'DOUYIN_PHOTO_DATA_NOT_FOUND',detectedType:'image',
  message:'Đã nhận diện bài ảnh Douyin nhưng không tìm thấy danh sách ảnh trong dữ liệu truy cập được.'};
 return {ok:true,platform:'douyin',detectedType:'image',mediaCount:images.length,downloadReady:false,watermarkVerified:false,
  items:images.map((image,i)=>({id:String(i+1),index:i+1,kind:'image',title:'Ảnh '+(i+1),thumbnail:image.url,downloadable:!!image.originalUrl,watermarkVerified:false,
    ...(image.originalUrl?{originalUrl:image.originalUrl,originalSourceKind:image.originalSourceKind}:{})}))};
}
