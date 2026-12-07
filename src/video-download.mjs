import {downloadDouyinPlayback} from './douyin-original.mjs';
// High-quality video download with a strict positive no-watermark metadata gate.
// Unknown or watermarked variants are never silently downloaded.
import {mkdtemp,readdir,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resolveShareLink} from './share-links.mjs';
const SIZE=35*1024*1024;
let running=false;
export class VideoDownloadError extends Error{
 constructor(code,message,status=422){super(message);this.code=code;this.status=status}
}
export function chooseNoWatermarkFormat(formats,platform='tiktok'){
 if(!Array.isArray(formats))return null;
 const clean=formats.filter(f=>{
  if(!f?.format_id||!f.vcodec||f.vcodec==='none')return false;
  const id=String(f.format_id).toLowerCase();
  const info=(String(f.format_note||'')+' '+id).toLowerCase();
  // TikTok's download_addr can be watermarked while play_addr/direct variants
  // can provide the playback asset without an overlaid TikTok logo.
  const explicitlyMarked=f.watermark===true||f.is_watermarked===true||
     f.has_watermark===true||/(?:watermarked|with[ _-]*watermark|has[ _-]*logo)/i.test(info);
  if(explicitlyMarked)return false;
  const positivelyClean=f.watermark===false||f.is_watermarked===false||
    f.has_watermark===false||/(?:without[ _-]*watermark|no[ _-]*watermark|watermark[ _-]*free|no[ _-]*logo)/i.test(info);
  // Prefer known TikTok playback assets, never marked download_addr URLs.
  const tikTokPlay=platform==='tiktok'&&
    (/^(?:play_addr|playaddr)(?:-|$)/i.test(id)||
     // Actual TikTok yt-dlp bitrateInfo formats have IDs such as
     // bytevc1_720p_382963-0 or h264_540p_899964-1, with an EMPTY note.
     // These are playback variants, unlike download_addr (often watermarked).
     /^(?:h264|h265|bytevc1|bytevc2|hevc|avc1)[_-]\d+p[_-]\d+(?:-\d+)?$/i.test(id)||
     (/^(?:h264|h265|bytevc1|bytevc2|hevc|avc1)[_-]/i.test(id)&&/direct video|playback|api/i.test(info)));
  if(platform==='tiktok'&&/^download(?:_addr)?(?:-|$)/i.test(id))return false;
  return positivelyClean||tikTokPlay;
 });
 clean.sort((a,b)=>(Number(b.height)||0)-(Number(a.height)||0)||
  (Number(b.tbr)||0)-(Number(a.tbr)||0));
 return clean[0]||null;
}

export async function prepareVideoDownload(url,platform,{executor,resolve=resolveShareLink,douyinFetch=downloadDouyinPlayback}={}){
 if(!['tiktok','douyin','facebook'].includes(platform))
  throw new VideoDownloadError('VIDEO_PLATFORM_UNSUPPORTED','Nền tảng chưa hỗ trợ tải video.');
 if(running)throw new VideoDownloadError('VIDEO_BUSY','Máy chủ miễn phí đang tải một video khác.',429);
 const u=new URL(url);
 if(u.protocol!=='https:')throw new VideoDownloadError('INVALID_URL','Liên kết không hợp lệ.');
 let target=url;
 if(platform==='tiktok'||platform==='douyin'){
  const expanded=await resolve(url,platform);
  if(!expanded.ok)throw new VideoDownloadError('SHORT_LINK_FAILED','Không mở được liên kết rút gọn.');
  if(expanded.detectedType==='image')throw new VideoDownloadError('NOT_A_VIDEO','Đây là bài đăng ảnh.');
  target=expanded.url;
 }
 running=true;let dir;
 try{
  let directDouyinError=null;
  if(platform==='douyin'){
   try{
    const source=await douyinFetch(url);
    return {...source,quality:{height:null,formatId:'douyin-play_addr'}};
   }catch(e){directDouyinError=e?.code||'DOUYIN_DIRECT_UNAVAILABLE';}
  }
  let run=executor;
  if(!run){try{({default:run}=await import('youtube-dl-exec'))}
   catch{throw new VideoDownloadError('VIDEO_TOOL_MISSING','Chưa cài bộ trích xuất video.',503)}}
  let metadata;
  try{
   metadata=await run(target,{dumpSingleJson:true,skipDownload:true,noWarnings:true,
    noPlaylist:true,noCacheDir:true}, {timeout:25000,maxBuffer:5*1024*1024});
  }catch{throw new VideoDownloadError('VIDEO_METADATA_FAILED',platform==='douyin'?
    'Douyin hạn chế yt-dlp và không tải được nguồn phát trực tiếp ('+(directDouyinError||'UNKNOWN')+').':
    'Chưa đọc được metadata video công khai.')}
  if(Number(metadata.duration)>600)throw new VideoDownloadError('VIDEO_TOO_LONG','Bản miễn phí chỉ hỗ trợ video tối đa 10 phút.');
  const variant=chooseNoWatermarkFormat(metadata.formats,platform);
  if(!variant)throw new VideoDownloadError('VIDEO_NO_CLEAN_SOURCE',
    platform==='douyin'?'Douyin không cung cấp định dạng video đã xác minh không logo.':
    'Không tìm thấy nguồn phát video không logo trong các định dạng TikTok trả về. Không dùng nguồn download_addr có thể gắn watermark.');
  dir=await mkdtemp(join(tmpdir(),'naw-video-'));
  const outfile=join(dir,'naw-video.%(ext)s');
  try{
   await run(target,{format:String(variant.format_id),output:outfile,
    noPlaylist:true,noWarnings:true,noCacheDir:true,restrictFilenames:true,
    noOverwrites:true,maxFilesize:'35M',mergeOutputFormat:'mp4'},
    {timeout:60000,maxBuffer:2*1024*1024});
  }catch{throw new VideoDownloadError('VIDEO_DOWNLOAD_FAILED','Không tải được tệp video gốc đã chọn.')}
  const files=await readdir(dir);
  const name=files.find(x=>/^naw-video\.mp4$/i.test(x));
  if(!name)throw new VideoDownloadError('VIDEO_OUTPUT_MISSING','Nguồn video không tạo được tệp MP4.');
  const file=join(dir,name),fs=await stat(file);
  if(!fs.isFile()||fs.size<512||fs.size>SIZE)
   throw new VideoDownloadError('VIDEO_SIZE_INVALID','Video không hợp lệ hoặc vượt giới hạn 35 MB.');
  return {data:await readFile(file),mime:'video/mp4',filename:'NawDownloader-video.mp4',
   quality:{height:Number(variant.height)||null,formatId:variant.format_id}};
 }finally{
  if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});
  running=false;
 }
}
