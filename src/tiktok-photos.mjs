// TikTok public web photo metadata parser. No secrets, authentication or download.
const sizeLimit=3_000_000;
function isHttpsUrl(s){try{return new URL(s).protocol==='https:'}catch{return false}}
export function parseTikTokPhotoHtml(html) {
  const scripts=['__UNIVERSAL_DATA_FOR_REHYDRATION__','SIGI_STATE','__NEXT_DATA__'];
  const candidates=[];
  for(const id of scripts){
    const escaped=id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=new RegExp('<script[^>]*\\bid=["\\\']'+escaped+'["\\\'][^>]*>([\\s\\S]*?)<\\/script>','i');
    const match=html.match(re);
    if(match){try{candidates.push(JSON.parse(match[1]))}catch{}}
  }
  const seen=new Set();const found=[];
  function walk(node,depth=0){
    if(!node || typeof node!=='object'||depth>22||seen.has(node))return;
    seen.add(node);
    const photoList=node.imagePost?.images||node.image_post_info?.images;
    if(Array.isArray(photoList)){
      for (const img of photoList) {
        const options=[...(img.imageURL?.urlList||[]),...(img.displayImage?.urlList||[]),
          ...(img.imageUrl?.urlList||[]),...(img.image_url?.url_list||[]),
          ...(img.display_image?.url_list||[]),...(img.downloadURL?.urlList||[]),
          ...(img.urlList||[])];
        const url=options.find(isHttpsUrl);
        // imageURL is the photo post's source image, distinct from displayImage
        // (preview) or video thumbnail. No watermark claim is inferred from URL.
        const originals=[...(img.imageURL?.urlList||[]),...(img.imageUrl?.urlList||[]),
          ...(img.image_url?.url_list||[])];
        const original=originals.find(isHttpsUrl)||null;
        if(url && !found.some(x=>x.url===url)){
          const item={url,width:Number(img.imageWidth)||null,height:Number(img.imageHeight)||null};
          if(original){item.originalUrl=original;item.originalSourceKind='imagePost.imageURL'}
          found.push(item);
        }
      }
    }
    if(Array.isArray(node)){for(const v of node.slice(0,150))walk(v,depth+1)}
    else {for(const [k,v] of Object.entries(node).slice(0,250))if(k!=='stats'&&k!=='comment')walk(v,depth+1)}
  }
  for(const obj of candidates)walk(obj);
  return found;
}
export async function inspectTikTokPhotos(postUrl) {
  const parsed=new URL(postUrl);
  if(parsed.protocol!=='https:' || !['www.tiktok.com','tiktok.com'].includes(parsed.hostname) || !/^\/@[^/]+\/photo\/\d+$/.test(parsed.pathname))
    return {ok:false,error:'PHOTO_URL_UNSUPPORTED',message:'Chỉ phân tích bài ảnh TikTok công khai với đường dẫn /@user/photo/id.'};
  let response;let html='';
  try{
    response=await fetch(parsed.origin+parsed.pathname,{redirect:'manual',signal:AbortSignal.timeout(14000),headers:{'user-agent':'Mozilla/5.0 (compatible; NawPreview/0.4; +https://example.invalid)',accept:'text/html'}});
    if(!response.ok)return {ok:false,error:'PHOTO_SOURCE_RESTRICTED',message:'TikTok không cung cấp trang ảnh công khai cho máy chủ.'};
    const size=Number(response.headers.get('content-length')||0);
    if(size>sizeLimit)return {ok:false,error:'PHOTO_RESPONSE_TOO_LARGE'};
    const reader=response.body?.getReader();
    if(!reader)return {ok:false,error:'PHOTO_RESPONSE_EMPTY'};
    const decoder=new TextDecoder();let bytes=0;
    while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>sizeLimit){await reader.cancel();return {ok:false,error:'PHOTO_RESPONSE_TOO_LARGE'}}html+=decoder.decode(value,{stream:true})}
    html+=decoder.decode();
  }catch{return {ok:false,error:'PHOTO_SOURCE_UNAVAILABLE',message:'Không truy cập được dữ liệu ảnh TikTok.'}}
  let photos=parseTikTokPhotoHtml(html);
  let fallbackUsed=null;
  if(!photos.length){
    const matches=parsed.pathname.match(/^\/@([^/]+)\/photo\/(\d+)$/);
    const username=matches?.[1],postId=matches?.[2];
    if(username&&postId){
      // Photo URLs often serve app-only HTML. Try the equivalent video-route metadata
      // and the public item-detail JSON API, without authentication or proxies.
      const alternate='https://www.tiktok.com/@'+username+'/video/'+postId;
      try{
        const alt=await fetch(alternate,{redirect:'manual',signal:AbortSignal.timeout(10000),
          headers:{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36','accept':'text/html'}});
        if(alt.ok && Number(alt.headers.get('content-length')||0)<=sizeLimit){
          const body=await alt.text();
          if(Buffer.byteLength(body)<=sizeLimit){photos=parseTikTokPhotoHtml(body);if(photos.length)fallbackUsed='video-page'}
        }
      }catch{}
      if(!photos.length){
        const endpoint=new URL('https://www.tiktok.com/api/item/detail/');
        for(const [k,v] of Object.entries({itemId:postId,aid:'1988',lang:'en',app_name:'tiktok_web',channel:'tiktok_web',device_platform:'web_pc',region:'US'}))endpoint.searchParams.set(k,v);
        try{
          const item=await fetch(endpoint.href,{redirect:'manual',signal:AbortSignal.timeout(10000),headers:{
            'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
            accept:'application/json','referer':alternate}});
          if(item.ok&&Number(item.headers.get('content-length')||0)<=sizeLimit){
            const body=await item.text();
            if(Buffer.byteLength(body)<=sizeLimit){
              const payload=JSON.parse(body);
              const wrapper='<script id="__NEXT_DATA__">'+JSON.stringify(payload)+'</script>';
              photos=parseTikTokPhotoHtml(wrapper);
              if(photos.length)fallbackUsed='item-detail';
            }
          }
        }catch{}
      }
    }
  }
  if(!photos.length){
    const diagnostic={
      htmlBytes:Buffer.byteLength(html),
      hasHydration:html.includes('__UNIVERSAL_DATA_FOR_REHYDRATION__'),
      hasSigi:html.includes('SIGI_STATE'),
      hasImagePost:html.includes('imagePost'),
      hasCaptcha:/(captcha|verify to continue|security check)/i.test(html),
      hasLogin:/(log in to tiktok|login-modal)/i.test(html),
    };
    console.info('[Photo inspector diagnostic]',JSON.stringify(diagnostic));
    const challengeLikely=diagnostic.hasCaptcha && !diagnostic.hasImagePost;
    return {ok:false,error:challengeLikely?'PHOTO_UPSTREAM_CHALLENGE':'PHOTO_DATA_NOT_FOUND',
      message:challengeLikely?
        'TikTok có dấu hiệu yêu cầu xác minh hoặc đăng nhập khi Render truy cập bài ảnh. Không thể lấy danh sách ảnh từ trang phản hồi.':
        'Không tìm thấy danh sách ảnh trong dữ liệu trang công khai. Không trả ảnh bìa thay cho album.',
      diagnostic};
  }
  return {ok:true,platform:'tiktok',mediaCount:photos.length,metadataSource:fallbackUsed||'photo-page',downloadReady:false,watermarkVerified:false,
    items:photos.map((p,i)=>({id:String(i+1),index:i+1,kind:'image',title:'Ảnh '+(i+1),
      thumbnail:p.url,width:p.width,height:p.height,watermarkVerified:false,downloadable:!!p.originalUrl,
      ...(p.originalUrl?{originalUrl:p.originalUrl,originalSourceKind:p.originalSourceKind}:{})})),
    message:'Đã nhận diện ảnh gốc từ bài TikTok khi metadata cung cấp imageURL; ảnh xem trước không thay thế ảnh gốc. Không thể tự động bảo đảm nội dung ảnh không có logo được người đăng chèn.'};
}
