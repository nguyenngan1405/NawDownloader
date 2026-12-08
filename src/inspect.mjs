import {inspectSocialMedia} from './social-inspect.mjs';
import { inspectDouyinSharePage } from './douyin-share.mjs';
import { resolveShareLink } from './share-links.mjs';
import { inspectDouyinPhotos } from './douyin-photos.mjs';
import { inspectTikTokPhotos } from './tiktok-photos.mjs';
import { summarizeFormats } from './formats.mjs';
// Preview-only extraction. Never return or fetch arbitrary media URLs.
export async function inspectMedia(inputUrl, platform) {
  if (['facebook','instagram','threads'].includes(platform)) return inspectSocialMedia(inputUrl,platform);
  if (!['tiktok','douyin'].includes(platform)) {
    return {ok:false,error:'INSPECTOR_NOT_CONFIGURED',message:'Nền tảng này chưa được tích hợp bộ phân tích.'};
  }
  const expanded=await resolveShareLink(inputUrl,platform);
  if(!expanded.ok) return {ok:false,error:expanded.error,message:expanded.message||'Không mở rộng được liên kết '+platform+'.'};
  inputUrl=expanded.url;
  if (platform==='douyin' && expanded.detectedType==='image') {
    const photo=await inspectDouyinPhotos(inputUrl);
    if(photo.ok&&photo.items.every(x=>x.downloadable&&x.originalUrl))return photo;
    const fallback=await inspectDouyinSharePage(inputUrl,'image');
    if(fallback.ok&&(!photo.ok|| (fallback.items.length===photo.items.length&&fallback.items.filter(x=>x.downloadable&&x.originalUrl).length>photo.items.filter(x=>x.downloadable&&x.originalUrl).length)))return fallback;
    if(photo.ok)return photo;
    return {...photo,error:'DOUYIN_PUBLIC_METADATA_UNAVAILABLE',detectedType:'image',
      message:'Đã xác định bài ảnh Douyin nhưng cả trang chính và trang chia sẻ công khai đều không cung cấp danh sách ảnh cho máy chủ. Không dùng ảnh bìa thay cho album.'};
  }
  if (platform==='douyin' && expanded.detectedType==='video') {
    const ssr=await inspectDouyinSharePage(inputUrl,'video');
    if(ssr.ok)return ssr;
  }
  if (platform==='tiktok' && expanded.detectedType==='image') {
    const result=await inspectTikTokPhotos(inputUrl);
    return {...result, detectedType:'image', resolvedShortLink:expanded.shortLink,
      message:result.ok?result.message:
      'Đã nhận diện đây là bài đăng ảnh TikTok, nhưng chưa lấy được danh sách ảnh. '+(result.message||'')};
  }
  let yt;
  try { ({default:yt}=await import('youtube-dl-exec')); }
  catch {return {ok:false,error:'EXTRACTOR_UNAVAILABLE',message:'Chưa cài đặt công cụ yt-dlp trên máy chủ.'};}
  let metadata;
  try {
    metadata=await yt(inputUrl,{
      dumpSingleJson:true, skipDownload:true, noWarnings:true,
      noPlaylist:true, noCacheDir:true,
      ignoreErrors:false,
    }, {timeout:25000, maxBuffer:5*1024*1024});
  } catch (err) {
    const diagnostic=String(err?.stderr || err?.message || err || '').slice(0,4000);
    const reason=/python|env:.*python3|not found|ENOENT/i.test(diagnostic)
      ? 'PYTHON_RUNTIME_MISSING'
      : /403|429|blocked|sign.?in|login|captcha|cookies|challenge/i.test(diagnostic)
      ? 'UPSTREAM_RESTRICTED'
      : /timeout|timed out|ETIMEDOUT/i.test(diagnostic)
      ? 'EXTRACTOR_TIMEOUT' : 'EXTRACTION_FAILED';
    console.error('['+platform+' inspector]', reason, diagnostic.replace(/https?:\/\/[^\s]+/g, '[URL]').replace(/(token|cookie|authorization)\s*[:=]\s*[^\s]+/gi, '$1=[REDACTED]').slice(0,1200));
    return {ok:false,error:reason,
      message:reason==='PYTHON_RUNTIME_MISSING'
       ? 'Render thiếu Python cần để chạy yt-dlp.'
       :reason==='UPSTREAM_RESTRICTED'
       ? platform+' yêu cầu phiên truy cập hợp lệ hoặc hạn chế truy cập từ máy chủ.'
       :reason==='EXTRACTOR_TIMEOUT'
       ? 'Hết thời gian phân tích video.'
       :'Không phân tích được video '+platform+'.',
      diagnostic:reason};
  }
  const entries=Array.isArray(metadata.entries)?metadata.entries:[metadata];
  const https=(s)=>typeof s==='string' && /^https:\/\/[^\s]+$/i.test(s)?s:null;
  const items=entries.filter(Boolean).slice(0,60).map((item,i)=>{
    const formats=Array.isArray(item.formats)?item.formats:[];
    const candidates=summarizeFormats(formats);
    const maxHeight=candidates.length?Math.max(...candidates.map(f=>f.height||0)):Number(item.height)||null;
    return {
      id:String(item.id||i+1).slice(0,100),
      index:i+1,
      title:String(item.title||metadata.title||'Media').slice(0,180),
      thumbnail:https(item.thumbnail)||https(item.thumbnails?.at?.(-1)?.url),
      kind:item.ext==='jpg'||item.ext==='png'||item.ext==='webp'?'image':'video',
      highestAvailableHeight:maxHeight,
      formats:candidates,
      watermarkVerified:false,
      downloadable:false
    };
  });
  return {ok:true,platform,detectedType:expanded.detectedType==='unknown'?'video':expanded.detectedType,items,mediaCount:items.length,
    downloadReady:false,watermarkVerified:false,
    message:'Đã phân tích metadata, chưa xác minh được bản gốc không watermark. Không cấp đường dẫn tải.'};
}
