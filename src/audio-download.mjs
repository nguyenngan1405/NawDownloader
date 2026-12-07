// Download only audio from a public TikTok, Douyin or Facebook video.
// Transcoding is delegated to yt-dlp/ffmpeg and bounded for Render free.
import {mkdtemp,readdir,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {resolveShareLink} from './share-links.mjs';

const MAX_BYTES=25*1024*1024;
let busy=false;
export class AudioDownloadError extends Error{
 constructor(code,message,status=422){super(message);this.code=code;this.status=status}
}
export async function prepareAudioDownload(url,platform,{executor,resolve=resolveShareLink}={}){
 if(!['tiktok','douyin','facebook'].includes(platform))
  throw new AudioDownloadError('AUDIO_PLATFORM_UNSUPPORTED','Nền tảng chưa hỗ trợ tách âm thanh.');
 if(busy)throw new AudioDownloadError('AUDIO_BUSY','Máy chủ miễn phí đang xử lý một tệp âm thanh khác.',429);
 const link=new URL(url);
 if(link.protocol!=='https:')throw new AudioDownloadError('INVALID_URL','Liên kết không an toàn.');
 let target=url;
 if(platform==='tiktok'||platform==='douyin'){
  const short=await resolve(url,platform);
  if(!short.ok)throw new AudioDownloadError('SHORT_LINK_FAILED','Không mở được liên kết rút gọn.');
  if(short.detectedType==='image')
   throw new AudioDownloadError('AUDIO_NOT_VIDEO','Bài đăng là album ảnh, không có video để tách âm thanh.');
  target=short.url;
 }
 busy=true;
 let directory;
 try{
  directory=await mkdtemp(join(tmpdir(),'naw-audio-'));
  let execute=executor;
  if(!execute){try{({default:execute}=await import('youtube-dl-exec'))}
   catch{throw new AudioDownloadError('AUDIO_TOOL_MISSING','Chưa cài công cụ xử lý âm thanh trên Render.',503)}}
  // Output path is controlled by us; never derived from the remote title.
  const output=join(directory,'naw-audio.%(ext)s');
  try{
   await execute(target,{noPlaylist:true,noWarnings:true,noCacheDir:true,
     extractAudio:true,audioFormat:'m4a',audioQuality:'0',
     maxFilesize:'25M',output,restrictFilenames:true,
     noOverwrites:true}, {timeout:40000,maxBuffer:1024*1024});
  }catch(e){
   const diagnostic=String(e?.stderr||e?.message||'');
   const code=/ffmpeg|ffprobe|not found/i.test(diagnostic)?'AUDIO_FFMPEG_MISSING':
    /429|403|login|cookies|private|sign in/i.test(diagnostic)?'AUDIO_UPSTREAM_RESTRICTED':'AUDIO_EXTRACTION_FAILED';
   throw new AudioDownloadError(code,code==='AUDIO_FFMPEG_MISSING'?
     'Render chưa có ffmpeg để xuất M4A.':'Không thể tách âm thanh từ bài đăng công khai này.');
  }
  const names=await readdir(directory);
  const name=names.find(x=>/^naw-audio\.m4a$/i.test(x));
  if(!name)throw new AudioDownloadError('AUDIO_OUTPUT_MISSING','Không tạo được tệp M4A hợp lệ.');
  const file=join(directory,name);
  const metadata=await stat(file);
  if(!metadata.isFile()||metadata.size<100||metadata.size>MAX_BYTES)
   throw new AudioDownloadError('AUDIO_SIZE_INVALID','Tệp âm thanh vượt giới hạn 25 MB hoặc không hợp lệ.');
  const data=await readFile(file);
  return {data,filename:'NawDownloader-audio.m4a',mime:'audio/mp4'};
 }finally{
  if(directory)await rm(directory,{recursive:true,force:true}).catch(()=>{});
  busy=false;
 }
}
