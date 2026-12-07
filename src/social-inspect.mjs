import {inspectInstagramPhoto} from './instagram-photos.mjs';
// Preview-only public social media inspection. No cookies, login, download URLs or watermark claims.
import {summarizeFormats} from './formats.mjs';
const socialHosts={
 facebook:new Set(['facebook.com','www.facebook.com','m.facebook.com','fb.watch']),
 instagram:new Set(['instagram.com','www.instagram.com']),
 threads:new Set(['threads.net','www.threads.net','threads.com','www.threads.com'])
};
const validHttps=s=>{try{const u=new URL(s);return u.protocol==='https:' && !u.username && !u.password}catch{return false}};
export function validateSocialUrl(input,platform){
 let u;try{u=new URL(input)}catch{return null}
 if(u.protocol!=='https:'||u.port||u.username||u.password||!socialHosts[platform]?.has(u.hostname.toLowerCase()))return null;
 return u;
}
export function recognizeSocialType(url,platform){
 const u=validateSocialUrl(url,platform);if(!u)return 'unknown';
 const p=u.pathname.toLowerCase();
 if(platform==='facebook'){
  if(/\/(reel|watch|videos|video\.php)(\/|$)/.test(p)||u.searchParams.has('v'))return 'video';
  return 'unknown';
 }
 if(platform==='instagram'){
  if(/^\/reel\//.test(p)||/^\/tv\//.test(p))return 'video';
  if(/^\/p\//.test(p))return 'unknown';// may contain photos, videos, or carousel
 }
 return 'unknown';
}
export function normalizeSocialMetadata(metadata,platform){
 const entries=Array.isArray(metadata?.entries)?metadata.entries:[metadata];
 const results=[];
 for(const [index,item] of entries.filter(Boolean).slice(0,50).entries()){
  const formats=summarizeFormats(item.formats||[]);
  const ext=String(item.ext||'').toLowerCase();
  const imgExtensions=new Set(['jpg','jpeg','png','webp','heic','avif']);
  const kind=imgExtensions.has(ext)||item._type==='image'?'image':'video';
  const images=Array.isArray(item.images)?item.images:[];
  if(images.length){
   for(const img of images.slice(0,35)){
    const thumb=[img.thumbnail,img.url,img.src].find(validHttps);
    results.push({id:String(img.id||results.length+1),index:results.length+1,kind:'image',
      title:String(item.title||'Ảnh').slice(0,140),thumbnail:thumb||null,
      width:Number(img.width)||null,height:Number(img.height)||null,watermarkVerified:false,downloadable:false});
   }
   continue;
  }
  const thumb=[item.thumbnail,item.thumbnails?.at?.(-1)?.url].find(validHttps)||null;
  results.push({id:String(item.id||index+1).slice(0,100),index:results.length+1,kind,
   title:String(item.title||item.description||'Nội dung').slice(0,160),thumbnail:thumb,
   highestAvailableHeight:formats.length?Math.max(...formats.map(x=>x.height||0)):Number(item.height)||null,
   formats,watermarkVerified:false,downloadable:false});
 }
 return {ok:results.length>0,platform,detectedType:results.every(x=>x.kind==='image')?'image':
   results.every(x=>x.kind==='video')?'video':'mixed',items:results,mediaCount:results.length,
   downloadReady:false,watermarkVerified:false,
   message:'Đã phân tích dữ liệu công khai. Không có nguồn tải không watermark được xác minh.'};
}
export async function inspectSocialMedia(url,platform,extractor){
 const u=validateSocialUrl(url,platform);
 if(!u)return {ok:false,error:'UNSUPPORTED_URL',platform};
 if(platform==='threads')return inspectThreadsPublic(u,extractor||fetch);
 let extract=extractor;
 if(!extract){try{({default:extract}=await import('youtube-dl-exec'))}
   catch{return {ok:false,platform,error:'EXTRACTOR_UNAVAILABLE'}}}
 try{
  const metadata=await extract(u.origin+u.pathname,{dumpSingleJson:true,skipDownload:true,noWarnings:true,
   noPlaylist:true,noCacheDir:true,ignoreErrors:false},{timeout:25000,maxBuffer:5*1024*1024});
  const result=normalizeSocialMetadata(metadata,platform);
  return result.ok?result:{ok:false,platform,error:'SOCIAL_MEDIA_NOT_FOUND',message:'Không tìm thấy media trong bài đăng công khai.'};
 }catch(e){
  const detail=String(e?.stderr||e?.message||'');
  if(platform==='instagram' && /^\/p\//.test(u.pathname) && /there is no video|no video in this post|unsupported url/i.test(detail)){
    return inspectInstagramPhoto(u.href);
  }
  const restricted=/login|log in|sign in|cookies|private|403|429|checkpoint|authentication|not available/i.test(detail);
  console.info('[social inspection]',platform,restricted?'RESTRICTED':'EXTRACTION_FAILED',detail.replace(/https?:\/\/[^\s]+/g,'[URL]').replace(/(cookie|token|session|authorization)\s*[:=]\s*[^\s]+/gi,'$1=[REDACTED]').slice(0,600));
  return {ok:false,platform,error:restricted?'SOCIAL_ACCESS_RESTRICTED':'SOCIAL_EXTRACTION_FAILED',
    detectedType:recognizeSocialType(u.href,platform),
    message:restricted?'Nền tảng yêu cầu đăng nhập hoặc hạn chế truy cập từ máy chủ.':
    'Chưa lấy được media từ bài đăng công khai.'};
 }
}
async function inspectThreadsPublic(u,fetcher=fetch){
 // Threads does not have a dependable built-in yt-dlp extractor.
 // Only use Open Graph metadata as a single-post preview, never as a gallery or download.
 let target=u;
 // threads.com/share/ID is a short sharing link: resolve only trusted Threads
 // redirects before looking for post metadata.
 if(/^\/share\/[^/]+\/?$/.test(u.pathname)){
   let resolved=false;
   for(let i=0;i<5;i++){
     let resp;
     try{resp=await fetcher(target.origin+target.pathname,{redirect:'manual',signal:AbortSignal.timeout(9000),
       headers:{accept:'text/html','user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1'}})}
     catch{return {ok:false,platform:'threads',error:'THREADS_SHARE_NETWORK_FAILED'}}
     if(resp.status>=300&&resp.status<400){
       let next;try{next=new URL(resp.headers.get('location'),target)}catch{return {ok:false,platform:'threads',error:'THREADS_BAD_REDIRECT'}}
       if(!validateSocialUrl(next.href,'threads'))return {ok:false,platform:'threads',error:'THREADS_UNSAFE_REDIRECT'};
       target=next;
       if(/^\/@[^/]+\/post\/[^/]+/.test(target.pathname)||/^\/t\/[^/]+/.test(target.pathname)){resolved=true;break}
     }else break;
   }
   if(!resolved)return {ok:false,platform:'threads',error:'THREADS_SHARE_UNRESOLVED',
     message:'Không mở được liên kết chia sẻ Threads thành bài đăng gốc.'};
 }
 const safe=target.origin+target.pathname;
 if(!/^\/@[^/]+\/post\/[^/]+/.test(target.pathname)&&!/^\/t\/[^/]+/.test(target.pathname))
  return {ok:false,platform:'threads',error:'THREADS_UNSUPPORTED_POST_URL',
   message:'Chỉ hỗ trợ liên kết bài đăng Threads công khai.'};
 let html='';
 try{
  const resp=await fetcher(safe,{redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{accept:'text/html','user-agent':'Mozilla/5.0 (compatible; NawPreview/0.6)'}});
  if(!resp.ok)return {ok:false,platform:'threads',error:'THREADS_ACCESS_RESTRICTED',
    message:'Không truy cập được bài đăng Threads công khai.'};
  // OG tags are normally near the start of HTML. Read only a bounded prefix;
  // Threads documents frequently advertise a multi-megabyte Content-Length.
  let n=0;const chunks=[];
  for await(const ch of resp.body){
    const remain=512_000-n;
    if(remain<=0)break;
    const bytes=Buffer.from(ch);chunks.push(bytes.subarray(0,remain));n+=Math.min(remain,bytes.length);
    if(n>=512_000)break;
  }
  html=Buffer.concat(chunks).toString('utf8');
 }catch{return {ok:false,platform:'threads',error:'THREADS_NETWORK_FAILED'}}
 const get=(property)=>{
  const tags=html.match(/<meta\b[^>]{0,1000}>/gi)||[];
  for(const tag of tags){
   const name=tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
   if(name!==property)continue;
   const content=tag.match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
   if(content)return content.replace(/&amp;/g,'&');
  }
  return null;
 };
 const photo=get('og:image'),title=get('og:title')||'Bài đăng Threads';
 const video=get('og:video:secure_url')||get('og:video:url')||get('og:video');
 const videoType=get('og:video:type')||'';
 const hasVideo=validHttps(video)&&(!videoType||/^video\//i.test(videoType));
 if(!validHttps(photo))return {ok:false,platform:'threads',error:'THREADS_METADATA_NOT_FOUND',
   message:'Trang công khai không trả ảnh xem trước. Chưa xác định được loại media.'};
 return {ok:true,platform:'threads',detectedType:'unknown',items:[{
  id:'preview',index:1,kind:'preview',title,thumbnail:photo,
  candidateMediaType:hasVideo?'video':'unknown',
  watermarkVerified:false,downloadable:false}],mediaCount:1,
  downloadReady:false,watermarkVerified:false,
  message:hasVideo?'Phát hiện tín hiệu video trong metadata Threads; chưa xác minh tệp gốc hay watermark.':
    'Chỉ tìm thấy ảnh đại diện bài đăng; chưa trích xuất ảnh/video gốc.'};
}
