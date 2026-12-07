// Download only audio from a public TikTok, Douyin or Facebook video.
// Transcoding is delegated to yt-dlp/ffmpeg and bounded for Render free.
import {mkdtemp,readdir,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {downloadDouyinPlayback} from './douyin-original.mjs';
import {resolveShareLink} from './share-links.mjs';

const MAX_BYTES=25*1024*1024;
let busy=false;
export class AudioDownloadError extends Error{
 constructor(code,message,status=422){super(message);this.code=code;this.status=status}
}
const execFileAsync=promisify(execFile);
export async function convertDouyinMp4ToM4a(bytes,folder){
 const input=join(folder,'douyin-source.mp4'),output=join(folder,'naw-audio.m4a');
 await writeFile(input,bytes);
 try{
  await execFileAsync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin',
    '-y','-i',input,'-vn','-c:a','aac','-b:a','192k',output],
    {timeout:30000,maxBuffer:512*1024});
 }catch{throw new AudioDownloadError('AUDIO_CONVERSION_FAILED','Không thể trích xuất âm thanh từ video Douyin.')}
 const meta=await stat(output).catch(()=>null);
 if(!meta||meta.size<100||meta.size>MAX_BYTES)
  throw new AudioDownloadError('AUDIO_SIZE_INVALID','Âm thanh Douyin không hợp lệ hoặc vượt 25 MB.');
 return readFile(output);
}
export async function prepareAudioDownload(url,platform,{executor,resolve=resolveShareLink,douyinFetch=downloadDouyinPlayback,convert=convertDouyinMp4ToM4a}={}){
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
  if(platform==='douyin'){
   let direct=null,lastCode='DOUYIN_PLAYBACK_UNAVAILABLE';
   // Share-page CDN links can be signed and temporarily unavailable.
   // Retry the first-party playback once; never fall back to 40-second
   // yt-dlp metadata retries that are known to fail on anonymous Render.
   for(let attempt=0;attempt<2&&!direct?.data;attempt++){
    try{direct=await douyinFetch(url)}
    catch(error){lastCode=error?.code||'DOUYIN_PLAYBACK_UNAVAILABLE'}
   }
   if(direct?.data){
    const audio=await convert(direct.data,directory);
    return {data:audio,filename:'NawDownloader-audio.m4a',mime:'audio/mp4'};
   }
   if(process.env.RUN_DOUYIN_AUDIO_DIAGNOSTIC==='1')
    console.info('[Douyin audio source]',JSON.stringify({ok:false,error:lastCode}));
   throw new AudioDownloadError('AUDIO_DOUYIN_SOURCE_UNAVAILABLE',
      'Máy chủ chưa lấy được video phát gốc Douyin để tách M4A ('+lastCode+').');
  }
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
