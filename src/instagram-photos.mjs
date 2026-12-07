// Public Instagram photo metadata parser, preview-only. Never use a post cover
// as a substitute for a carousel or imply verified watermark-free originals.
function imageUrl(obj){
 const candidates=[obj?.display_url,obj?.displayUrl,obj?.image_versions2?.candidates?.[0]?.url,
 obj?.image_versions?.[0]?.url,obj?.image?.url,obj?.thumbnail_src];
 return candidates.find(x=>typeof x==='string'&&/^https:\/\//.test(x))||null;
}
function collectMedia(root){
 const found=[];const seen=new WeakSet();let carouselDetected=false;
 const add=(node)=>{
  if(!node||typeof node!=='object')return;
  const imgs=node.edge_sidecar_to_children?.edges?.map(x=>x.node)||node.carousel_media||node.carouselMedia;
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
export function parseInstagramPhotoHtml(html){
 const blobs=[];
 const scripts=html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi)||[];
 for(const tag of scripts.slice(0,160)){
  const raw=tag.replace(/^<script[^>]*>/i,'').replace(/<\/script>$/i,'').trim();
  if(!raw||raw.length>2_000_000)continue;
  for(const candidate of [raw,raw.startsWith('window._sharedData =')?raw.slice(raw.indexOf('=')+1).replace(/;\s*$/,''):null]){
   if(!candidate)continue;
   try{blobs.push(JSON.parse(candidate));break}catch{}
  }
 }
 let best=[];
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
 const endpoint=u.origin+u.pathname;
 for(const variant of [endpoint,endpoint.replace(/\/$/,'')+'/embed/captioned/']){
  try{
   const response=await fetcher(variant,{redirect:'manual',signal:AbortSignal.timeout(12000),
     headers:{accept:'text/html','user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'}});
   if(!response.ok)continue;
   const chunks=[];let bytes=0;
   for await(const c of response.body){bytes+=c.length;if(bytes>2_000_000)break;chunks.push(Buffer.from(c))}
   if(bytes>2_000_000)continue;
   const found=parseInstagramPhotoHtml(Buffer.concat(chunks).toString('utf8'));
   if(found.length)return {ok:true,platform:'instagram',detectedType:'image',
    mediaCount:found.length,downloadReady:false,watermarkVerified:false,
    items:found.map((src,i)=>({id:String(i+1),index:i+1,kind:'image',title:'Ảnh '+(i+1),
      thumbnail:src,watermarkVerified:false,downloadable:false})),
    message:'Tìm thấy ảnh trong metadata công khai. Chưa xác minh được toàn bộ album hoặc nguồn không watermark.'};
  }catch{}
 }
 return {ok:false,platform:'instagram',detectedType:'unknown',error:'INSTAGRAM_PHOTO_METADATA_UNAVAILABLE',
   message:'Đây có thể là bài ảnh Instagram nhưng máy chủ chưa lấy được metadata ảnh. Không thay ảnh bìa cho album.'};
}
