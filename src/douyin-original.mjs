// Fetch Douyin's first-party playback stream from its public share page.
// Never use download_addr (which may carry a platform watermark) or cover art.
import {extractBalancedJson,parseDouyinPlaybackSources} from './douyin-share.mjs';
import {resolveShareLink} from './share-links.mjs';

const MAX_BYTES=35*1024*1024;
const MAX_HTML=3*1024*1024;
const ALLOWED=['douyinvod.com','douyincdn.com','douyincdn.cn','zjcdn.com','bytecdn.cn','snssdk.com','douyin.com','toutiaovod.com','ixigua.com'];
export class DouyinOriginalError extends Error{
 constructor(code,message){super(message);this.code=code;this.status=422}
}
export function allowedDouyinVideoHost(raw){
 try{
  const u=new URL(raw);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    ALLOWED.some(x=>u.hostname===x||u.hostname.endsWith('.'+x));
 }catch{return false}
}
async function boundedBody(resp,limit){
 const size=Number(resp.headers?.get?.('content-length')||0);
 if(size>limit)throw new DouyinOriginalError('DOUYIN_TOO_LARGE','Tệp Douyin vượt dung lượng cho phép.');
 const chunks=[];let bytes=0;
 for await(const block of resp.body||[]){
  const part=Buffer.from(block);bytes+=part.length;
  if(bytes>limit)throw new DouyinOriginalError('DOUYIN_TOO_LARGE','Tệp Douyin vượt dung lượng cho phép.');
  chunks.push(part);
 }
 return Buffer.concat(chunks);
}
export async function getDouyinPlaybackCandidates(postUrl,{fetcher=fetch,resolve=resolveShareLink}={}){
 const link=await resolve(postUrl,'douyin');
 if(!link.ok)throw new DouyinOriginalError('DOUYIN_LINK_FAILED','Không mở được link Douyin.');
 const u=new URL(link.url);
 const found=u.pathname.match(/\/(?:video|share\/video)\/(\d{8,25})/);
 if(!found)throw new DouyinOriginalError('DOUYIN_VIDEO_ID_MISSING','Không xác định được mã video Douyin.');
 const target='https://www.iesdouyin.com/share/video/'+found[1]+'/';
 const headers={'user-agent':'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
  'accept':'text/html,application/xhtml+xml','accept-language':'zh-CN,zh;q=0.9'};
 let response;
 try{response=await fetcher(target,{redirect:'manual',signal:AbortSignal.timeout(12500),headers})}
 catch{throw new DouyinOriginalError('DOUYIN_SHARE_NETWORK_FAILED','Không truy cập được trang chia sẻ Douyin.')}
 if(!response.ok)throw new DouyinOriginalError('DOUYIN_SHARE_RESTRICTED','Douyin không cung cấp metadata công khai.');
 const html=(await boundedBody(response,MAX_HTML)).toString('utf8');
 let urls=parseDouyinPlaybackSources(html);
 // Some Douyin share pages set an ephemeral ttwid cookie on first response.
 if(!urls.length){
  const cookie=(response.headers.get('set-cookie')||'').match(/(?:^|[;,\s])(ttwid=[^;,\s]+)/i)?.[1];
  if(cookie){
   try{
    const retried=await fetcher(target,{redirect:'manual',signal:AbortSignal.timeout(12500),headers:{...headers,cookie}});
    if(retried.ok)urls=parseDouyinPlaybackSources((await boundedBody(retried,MAX_HTML)).toString('utf8'));
   }catch{}
  }
 }
 const allowed=urls.filter(allowedDouyinVideoHost).slice(0,6);
 if(process.env.RUN_DOUYIN_DIRECT_DIAGNOSTIC==='1')
  console.info('[Douyin playback source hosts]',JSON.stringify({
    count:urls.length,hosts:[...new Set(urls.map(u=>{try{return new URL(u).hostname}catch{return 'invalid'}}))].slice(0,15),
    allowed:allowed.length
  }));
 if(!allowed.length)throw new DouyinOriginalError('DOUYIN_PLAYBACK_SOURCE_MISSING','Trang Douyin không cung cấp nguồn phát video gốc có thể truy cập.');
 return {sources:allowed,postId:found[1]};
}
export async function downloadDouyinPlayback(postUrl,{fetcher=fetch,resolve=resolveShareLink}={}){
 const {sources}=await getDouyinPlaybackCandidates(postUrl,{fetcher,resolve});
 const errors=[];
 for(const initial of sources){
  let url=initial;
  for(let hop=0;hop<4;hop++){
   let response;
   try{response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(20000),
     headers:{'user-agent':'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
       accept:'video/mp4,application/octet-stream,*/*','referer':'https://www.douyin.com/'}})}
   catch{errors.push('NETWORK_FAILED');break}
   if(response.status>=300&&response.status<400){
    const loc=response.headers.get('location');
    let redirect;
    try{redirect=new URL(loc,url).href}catch{errors.push('REDIRECT_INVALID');break}
    if(!allowedDouyinVideoHost(redirect)){errors.push('REDIRECT_DENIED');break}
    url=redirect;continue;
   }
   if(!response.ok){errors.push('HTTP_'+response.status);break}
   let media;
   try{media=await boundedBody(response,MAX_BYTES)}catch(e){if(e.code==='DOUYIN_TOO_LARGE')throw e;errors.push('READ_FAILED');break}
   if(media.length>512&&media.toString('ascii',4,8)==='ftyp'){
    return {data:media,filename:'NawDownloader-Douyin.mp4',mime:'video/mp4',sourceKind:'douyin-play_addr'};
   }
   errors.push('NON_MP4');break;
  }
 }
 console.info('[Douyin direct playback]',JSON.stringify({ok:false,reasons:[...new Set(errors)].slice(0,8)}));
 throw new DouyinOriginalError('DOUYIN_PLAYBACK_FETCH_FAILED',
  'Douyin trả nguồn phát nhưng máy chủ chưa tải được MP4 hợp lệ.');
}
