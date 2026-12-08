import {saveInspection,getInspection} from './inspection-snapshots.mjs';
import {preparePhotoDownload,prepareSinglePhotoDownload,PhotoDownloadError} from './photo-download.mjs';
import {prepareVideoDownload,VideoDownloadError} from './video-download.mjs';
import {prepareAudioDownload,AudioDownloadError} from './audio-download.mjs';
import http from 'node:http';
import { URL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { inspectMedia } from './inspect.mjs';
import { sampleCases } from './samples.mjs';

const socialSamples=[
  {id:'instagram-post',platform:'instagram',url:'https://www.instagram.com/p/Dgmyz3bhu1f/'},
  {id:'instagram-new-photo',platform:'instagram',url:'https://www.instagram.com/p/DgnT7I8IMSu/'},
  {id:'instagram-reel',platform:'instagram',url:'https://www.instagram.com/reel/DepD_o3yRkT/'},
  {id:'threads-share',platform:'threads',url:'https://www.threads.com/share/BAFWDEDGdD'}
];
const PORT = Number(process.env.PORT || 3000);
const MAX_BYTES = 8192;
const providers = {
  tiktok: ['tiktok.com', 'www.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
  douyin: ['douyin.com', 'www.douyin.com', 'v.douyin.com', 'm.douyin.com', 'iesdouyin.com', 'www.iesdouyin.com'],
  facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.watch'],
  instagram: ['instagram.com', 'www.instagram.com'],
  threads: ['threads.net', 'www.threads.net', 'threads.com', 'www.threads.com'],
  x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'],
  pinterest: ['pinterest.com', 'www.pinterest.com', 'pin.it'],
  xiaohongshu: ['xiaohongshu.com', 'www.xiaohongshu.com', 'xhslink.com'],
  snapchat: ['snapchat.com', 'www.snapchat.com'],
  youtube: ['youtube.com', 'www.youtube.com', 'youtu.be', 'm.youtube.com'],
  bilibili: ['bilibili.com', 'www.bilibili.com', 'b23.tv'],
};
const json=(res,status,value)=>{const body=JSON.stringify(value);res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','content-length':Buffer.byteLength(body)});res.end(body)};
function classify(input) {
  if(typeof input==='string' && !input.startsWith('https://')){
    const match=input.match(/https:\/\/[^\s<>\u3000]+/);
    if(match)input=match[0].replace(/[，。；、，]+$/,'');
  }
  if (typeof input !== 'string' || input.length > 4096) return {error:'INVALID_URL'};
  let u;
  try {u=new URL(input.trim())} catch {return {error:'INVALID_URL'}}
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash.length > 2048) return {error:'UNSUPPORTED_URL'};
  const hostname=u.hostname.toLowerCase();
  const platform=Object.entries(providers).find(([,domains])=>domains.includes(hostname))?.[0];
  if (!platform) return {error:'UNSUPPORTED_PLATFORM'};
  return {platform, url:u.toString()};
}
const server=http.createServer(async(req,res)=>{
  try {
    const path=new URL(req.url || '/', 'http://localhost').pathname;
    if (req.method==='GET' && path==='/preview') {
      const html=await readFile(new URL('../public/preview.html',import.meta.url));
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; img-src https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",'x-content-type-options':'nosniff'});
      return res.end(html);
    }
    if (req.method==='GET' && (path==='/' || path==='/health')) return json(res,200,{ok:true,name:'Naw Downloader',version:'0.6.0',status:'online',downloadReady:false});
    if (req.method==='GET' && path.startsWith('/api/diagnostic/social/')) {
      const id=path.slice('/api/diagnostic/social/'.length);
      const sample=socialSamples.find(x=>x.id===id);
      if(!sample)return json(res,404,{ok:false,error:'SAMPLE_NOT_FOUND'});
      const result=await inspectMedia(sample.url,sample.platform);
      return json(res,result.ok?200:422,{sampleId:sample.id,...result});
    }
    if (req.method==='GET' && path==='/api/diagnostic/new-douyin-sample') {
      const result=await inspectMedia('https://v.douyin.com/KkEnJpE1HEA/','douyin');
      return json(res,result.ok?200:422,result);
    }
    if (req.method==='GET' && path.startsWith('/api/diagnostic/case/')) {
      const id=path.slice('/api/diagnostic/case/'.length);
      const sample=sampleCases.find(x=>x.id===id);
      if(!sample)return json(res,404,{ok:false,error:'SAMPLE_NOT_FOUND'});
      const result=await inspectMedia(sample.url,sample.platform);
      return json(res,result.ok?200:422,{sampleId:sample.id,...result});
    }
    if (req.method==='GET' && path==='/api/diagnostic/shortlink-sample') {
      const result=await inspectMedia('https://vt.tiktok.com/ZSsTpTc3p/','tiktok');
      return json(res,result.ok?200:422,result);
    }
    if (req.method==='GET' && path==='/api/diagnostic/wallpaper-sample') {
      const result=await inspectMedia('https://www.tiktok.com/@fps_wallpaper/video/7441392623589412139','tiktok');
      return json(res,result.ok?200:422,result);
    }
    if (req.method==='GET' && path==='/api/diagnostic/photo-sample') {
      const result=await inspectMedia('https://www.tiktok.com/@banhanggiatot07/photo/7703363909855546645','tiktok');
      return json(res,result.ok?200:422,result);
    }
    if (req.method==='GET' && path==='/api/diagnostic/tiktok-sample') {
      const result=await inspectMedia('https://www.tiktok.com/@vdhiep2k1/video/7689794910924410132','tiktok');
      return json(res,result.ok?200:422,result);
    }
    if (req.method==='GET' && path==='/api/capabilities') return json(res,200,{ok:true,platforms:Object.keys(providers),photoSelectionPreview:true,highestAvailableQualityMetadata:true,noWatermarkRequired:true,downloadReady:false,audioM4aEnabled:true,videoNoWatermarkGateEnabled:true,photoZipNoWatermarkGateEnabled:true,photoSingleEndpointEnabled:true,notes:'M4A audio extraction is enabled for supported public video URLs; image/video downloads remain blocked until original no-watermark verification.'});
    // One photo at a time so an album can have any number of images without
    // building a huge ZIP in the limited memory of Render Free.
    if (req.method==='POST' && path==='/api/download/image') {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>MAX_BYTES)return json(res,413,{ok:false,error:'REQUEST_TOO_LARGE'})}
      let body;try{body=JSON.parse(raw)}catch{return json(res,400,{ok:false,error:'INVALID_JSON'})}
      const parsed=classify(body?.url);
      if(parsed.error)return json(res,400,{ok:false,error:parsed.error});
      try {
        const snapshot=getInspection(body.snapshotId,parsed.url,parsed.platform);
        if(body.snapshotId&&!snapshot)return json(res,409,{ok:false,error:'INSPECTION_EXPIRED',message:'Phiên xem trước đã hết hạn. Hãy dán lại liên kết để phân tích.'});
        const media=await prepareSinglePhotoDownload(parsed.url,parsed.platform,body.index,
          snapshot?{inspect:async()=>snapshot}:{});
        res.writeHead(200,{'content-type':media.mime,
          'content-disposition':'attachment; filename="'+media.filename+'"',
          'cache-control':'no-store','x-content-type-options':'nosniff',
          'content-length':media.data.length});
        return res.end(media.data);
      } catch(e) {
        if(e instanceof PhotoDownloadError)return json(res,e.status,{ok:false,error:e.code,message:e.message});
        return json(res,500,{ok:false,error:'PHOTO_SERVER_ERROR'});
      }
    }
    if (req.method==='POST' && path==='/api/download/images') {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>MAX_BYTES)return json(res,413,{ok:false,error:'REQUEST_TOO_LARGE'})}
      let body;try{body=JSON.parse(raw)}catch{return json(res,400,{ok:false,error:'INVALID_JSON'})}
      const parsed=classify(body?.url);
      if(parsed.error)return json(res,400,{ok:false,error:parsed.error});
      try{
        const snapshot=getInspection(body.snapshotId,parsed.url,parsed.platform);
        if(body.snapshotId&&!snapshot)return json(res,409,{ok:false,error:'INSPECTION_EXPIRED',message:'Phiên xem trước đã hết hạn. Hãy phân tích lại.'});
        const media=await preparePhotoDownload(parsed.url,parsed.platform,body?.indices,
          snapshot?{inspect:async()=>snapshot}:{});
        res.writeHead(200,{'content-type':media.mime,
         'content-disposition':'attachment; filename="'+media.filename+'"',
         'cache-control':'no-store','x-content-type-options':'nosniff',
         'content-length':media.data.length});
        return res.end(media.data);
      }catch(e){
        if(e instanceof PhotoDownloadError)return json(res,e.status,{ok:false,error:e.code,message:e.message});
        console.error('[photo download] Unexpected failure');
        return json(res,500,{ok:false,error:'PHOTO_SERVER_ERROR'});
      }
    }
    if (req.method==='POST' && path==='/api/download/video') {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>MAX_BYTES)return json(res,413,{ok:false,error:'REQUEST_TOO_LARGE'})}
      let body;try{body=JSON.parse(raw)}catch{return json(res,400,{ok:false,error:'INVALID_JSON'})}
      const parsed=classify(body?.url);
      if(parsed.error)return json(res,400,{ok:false,error:parsed.error});
      try{
        const media=await prepareVideoDownload(parsed.url,parsed.platform);
        res.writeHead(200,{'content-type':'video/mp4',
         'content-disposition':'attachment; filename="NawDownloader-video.mp4"',
         'cache-control':'no-store','x-content-type-options':'nosniff',
         'content-length':media.data.length});
        return res.end(media.data);
      }catch(e){
        if(e instanceof VideoDownloadError)return json(res,e.status,{ok:false,error:e.code,message:e.message});
        console.error('[video download] Unexpected failure');
        return json(res,500,{ok:false,error:'VIDEO_SERVER_ERROR'});
      }
    }
    if (req.method==='POST' && path==='/api/download/audio') {
      let raw='';
      for await(const chunk of req){
        raw+=chunk;
        if(Buffer.byteLength(raw)>MAX_BYTES)return json(res,413,{ok:false,error:'REQUEST_TOO_LARGE'});
      }
      let body;try{body=JSON.parse(raw)}catch{return json(res,400,{ok:false,error:'INVALID_JSON'})}
      const parsed=classify(body?.url);
      if(parsed.error)return json(res,400,{ok:false,error:parsed.error});
      try{
        const media=await prepareAudioDownload(parsed.url,parsed.platform);
        res.writeHead(200,{'content-type':media.mime,
          'content-disposition':'attachment; filename="NawDownloader-audio.m4a"',
          'cache-control':'no-store','x-content-type-options':'nosniff',
          'content-length':media.data.length});
        return res.end(media.data);
      }catch(e){
        if(e instanceof AudioDownloadError)return json(res,e.status,{ok:false,error:e.code,message:e.message});
        console.error('[audio download] Unexpected failure');
        return json(res,500,{ok:false,error:'AUDIO_SERVER_ERROR',message:'Lỗi máy chủ xử lý âm thanh.'});
      }
    }
    if (req.method==='POST' && (path==='/api/resolve' || path==='/api/inspect')) {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>MAX_BYTES) return json(res,413,{ok:false,error:'REQUEST_TOO_LARGE'})}
      let body;try {body=JSON.parse(raw)}catch{return json(res,400,{ok:false,error:'INVALID_JSON'})}
      const result=classify(body?.url);
      if(result.error)return json(res,400,{ok:false,error:result.error});
      if (path==='/api/inspect') {
        const inspected=await inspectMedia(result.url,result.platform);
        const snapshotId=saveInspection(result.url,result.platform,inspected);
        return json(res,inspected.ok?200:inspected.error==='INSPECTOR_NOT_CONFIGURED'?501:422,
          snapshotId?{...inspected,snapshotId}:inspected);
      }
      return json(res,501,{ok:false,platform:result.platform,error:'EXTRACTOR_NOT_CONFIGURED',message:'Chưa có bộ xử lý được kiểm thử để tải không watermark; không trả về tệp có watermark.',media:[]});
    }
    return json(res,404,{ok:false,error:'NOT_FOUND'});
  }catch(e){return json(res,500,{ok:false,error:'SERVER_ERROR'})}
});
if(process.env.NODE_ENV!=='test') server.listen(PORT,'0.0.0.0',()=>{
  console.log(`NAW listening on ${PORT}`);
  if(process.env.RUN_DOUYIN_NEW_ALBUM_DIAGNOSTIC==='1'){
    (async()=>{
      for(const [label,url] of [['album34','https://v.douyin.com/mV07FRFJKe4/'],['album1','https://v.douyin.com/SIMSCNLrLEg/']]){
        try{
          const detail=await inspectMedia(url,'douyin');
          console.info('[Douyin new album diagnostic]',JSON.stringify({
            label,ok:detail.ok,error:detail.error,count:detail.mediaCount||0,
            originalCount:(detail.items||[]).filter(x=>x.originalSourceKind==='douyin-post-image').length,
            kinds:[...new Set((detail.items||[]).map(x=>x.kind))]
          }));
          const snapshotId=saveInspection(url,'douyin',detail);
          const results=[],hashes=new Set();
          const {createHash}=await import('node:crypto');
          const expected=label==='album34'?34:1;
          for(const item of detail.items||[]){
            try{
              const snapshot=getInspection(snapshotId,url,'douyin');
              if(!snapshot)throw new Error('SNAPSHOT_MISSING');
              const data=await prepareSinglePhotoDownload(url,'douyin',item.index,{inspect:async()=>snapshot});
              const hash=createHash('sha256').update(data.data).digest('hex');
              const duplicate=hashes.has(hash);hashes.add(hash);
              results.push({index:item.index,ok:!duplicate,duplicate,bytes:data.data.length,mime:data.mime});
            }catch(e){results.push({index:item.index,ok:false,error:e.code||e.message||'UNKNOWN'})}
            console.info('[Douyin full album item]',JSON.stringify({label,...results.at(-1)}));
          }
          console.info('[Douyin full album result]',JSON.stringify({label,expected,detected:detail.items?.length||0,passed:results.filter(x=>x.ok).length,unique:hashes.size,ok:detail.ok&&results.length===expected&&results.every(x=>x.ok)}));
        }catch(e){console.info('[Douyin new album diagnostic]',JSON.stringify({label,error:e.code||'UNKNOWN'}))}
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_DOUYIN_PHOTO_COUNT_DIAGNOSTIC==='1'){
    (async()=>{
      const url='https://v.douyin.com/tQqsTkh_lfA/';
      try{
        const {resolveShareLink}=await import('./share-links.mjs');
        const {inspectDouyinPhotos}=await import('./douyin-photos.mjs');
        const {inspectDouyinSharePage}=await import('./douyin-share.mjs');
        const resolved=await resolveShareLink(url,'douyin');
        console.info('[Douyin flower resolve]',JSON.stringify({ok:resolved.ok,type:resolved.detectedType,path:(()=>{try{return new URL(resolved.url).pathname}catch{return null}})()}));
        if(!resolved.ok)return;
        const main=await inspectDouyinPhotos(resolved.url);
        const share=await inspectDouyinSharePage(resolved.url,'image');
        console.info('[Douyin flower count]',JSON.stringify({
          main:{ok:main.ok,count:main.mediaCount||0,error:main.error},
          share:{ok:share.ok,count:share.mediaCount||0,error:share.error},
          mainUnique:new Set((main.items||[]).map(x=>x.thumbnail)).size,
          shareUnique:new Set((share.items||[]).map(x=>x.thumbnail)).size
        }));
      }catch(e){console.info('[Douyin flower count]',JSON.stringify({error:e.code||'UNKNOWN'}))}
    })().catch(()=>{});
  }
  if(process.env.RUN_DOUYIN_AUDIO_DIAGNOSTIC==='1'){
    (async()=>{
      try{
        const file=await prepareAudioDownload('https://v.douyin.com/88Hp5953bwc/','douyin');
        console.info('[Douyin audio diagnostic]',JSON.stringify({ok:true,bytes:file.data.length,mime:file.mime}));
      }catch(e){
        console.info('[Douyin audio diagnostic]',JSON.stringify({ok:false,error:e?.code||'UNKNOWN'}));
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_DOUYIN_DIRECT_DIAGNOSTIC==='1'){
    (async()=>{
      const {downloadDouyinPlayback}=await import('./douyin-original.mjs');
      for(const [label,url] of [['sample1','https://v.douyin.com/88Hp5953bwc/'],['sample2','https://v.douyin.com/DBjNZbXLVbc/']]){
        try{
          const file=await downloadDouyinPlayback(url);
          console.info('[Douyin direct diagnostic]',JSON.stringify({label,ok:true,bytes:file.data.length,mime:file.mime}));
        }catch(e){
          console.info('[Douyin direct diagnostic]',JSON.stringify({label,ok:false,error:e?.code||'UNEXPECTED_ERROR'}));
        }
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_DOUYIN_DIAGNOSTIC==='1'){
    (async()=>{
      const {resolveShareLink}=await import('./share-links.mjs');
      const {spawnSync}=await import('node:child_process');
      const check=spawnSync('ffmpeg',['-version'],{timeout:3000,encoding:'utf8'});
      console.info('[Douyin environment]',JSON.stringify({ffmpegAvailable:!check.error&&check.status===0,ffmpegError:check.error?.code||null}));
      const yt=(await import('youtube-dl-exec')).default;
      for(const [label,url] of [['sample1','https://v.douyin.com/88Hp5953bwc/'],['sample2','https://v.douyin.com/DBjNZbXLVbc/']]){
        try{
          const resolved=await resolveShareLink(url,'douyin');
          console.info('[Douyin resolve diagnostic]',JSON.stringify({label,ok:resolved.ok,error:resolved.error,type:resolved.detectedType,pathname:(()=>{try{return new URL(resolved.url).pathname}catch{return null}})()}));
          if(!resolved.ok)continue;
          const page=await inspectMedia(url,'douyin');
          console.info('[Douyin preview diagnostic]',JSON.stringify({label,ok:page.ok,error:page.error,source:page.metadataSource,height:page.items?.[0]?.highestAvailableHeight,playback:page.items?.[0]?.playbackSourceAvailable,formats:page.items?.[0]?.formats?.length||0}));
          try{
            const data=await yt(resolved.url,{dumpSingleJson:true,skipDownload:true,noWarnings:true,noPlaylist:true,noCacheDir:true},{timeout:27000,maxBuffer:5*1024*1024});
            console.info('[Douyin yt metadata]',JSON.stringify({label,ok:true,formatCount:data.formats?.length||0,
              variants:(data.formats||[]).slice(0,22).map(x=>({id:x.format_id,note:x.format_note,height:x.height,ext:x.ext,vcodec:x.vcodec,acodec:x.acodec})),
              topKeys:Object.keys(data).filter(x=>/url|format|height|video|play|ext/i.test(x)).slice(0,15)}));
          }catch(e){console.info('[Douyin yt metadata]',JSON.stringify({label,ok:false,reason:/403|429|cookie|login|captcha/i.test(String(e?.stderr||e?.message))?'UPSTREAM_RESTRICTED':'EXTRACTION_FAILED'}))}
        }catch{console.info('[Douyin diagnostic]',JSON.stringify({label,error:'UNEXPECTED_ERROR'}))}
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_TIKTOK_PHOTO_DIAGNOSTIC==='1'){
    (async()=>{
      const url='https://vt.tiktok.com/ZSswFwruY/';
      try{
        const info=await inspectMedia(url,'tiktok');
        console.info('[TikTok album diagnostic]',JSON.stringify({
          ok:info.ok,error:info.error,mediaCount:info.mediaCount,
          sources:(info.items||[]).map(x=>({
            index:x.index,hasOriginal:!!x.originalUrl,
            kind:x.originalSourceKind||'none',
            sourceHost:(()=>{try{return new URL(x.originalUrl||'').hostname}catch{return null}})(),
            width:x.width,height:x.height
          })).slice(0,25)
        }));
        if(info.ok&&info.items?.length){
          const results=[];
          for(const item of info.items){
            try{
              const file=await prepareSinglePhotoDownload(url,'tiktok',item.index);
              results.push({index:item.index,ok:true,bytes:file.data.length,mime:file.mime});
            }catch(error){
              results.push({index:item.index,ok:false,error:error.code||'UNKNOWN'});
            }
          }
          console.info('[TikTok album download all]',JSON.stringify(results));
        }
      }catch(error){
        console.info('[TikTok album diagnostic]',JSON.stringify({ok:false,error:error.code||'UNKNOWN'}));
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_TIKTOK_DOWNLOAD_DIAGNOSTIC==='1'){
    (async()=>{
      try{
        const media=await prepareVideoDownload('https://vt.tiktok.com/ZSswNWY9g/','tiktok');
        console.info('[TikTok download diagnostic]',JSON.stringify({
          ok:true,bytes:media.data.length,mime:media.mime,formatId:media.quality?.formatId
        }));
      }catch(error){
        console.info('[TikTok download diagnostic]',JSON.stringify({
          ok:false,error:error?.code||'UNKNOWN'
        }));
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_TIKTOK_FORMAT_DIAGNOSTIC==='1'){
    (async()=>{
      for(const link of ['https://vt.tiktok.com/ZSswNWY9g/','https://vt.tiktok.com/ZSswLs2d4/']){
        try {
          const result=await inspectMedia(link,'tiktok');
          console.info('[TikTok format diagnostic]',JSON.stringify({
            link:link.split('/').at(-2),ok:result.ok,error:result.error,
            type:result.detectedType,formats:(result.items||[]).flatMap(i=>i.formats||[])
              .map(f=>({id:f.formatId,note:f.formatNote,height:f.height,codec:f.extension,watermark:f.watermarkStatus})).slice(0,30)
          }));
        }catch{console.info('[TikTok format diagnostic] UNEXPECTED_ERROR')}
      }
    })().catch(()=>{});
  }
  if(process.env.RUN_SOCIAL_DIAGNOSTIC==='1'){
    (async()=>{for(const sample of socialSamples){
      try{const result=await inspectMedia(sample.url,sample.platform);
        console.info('[Social regression]',sample.id,result.ok?'OK':result.error,result.detectedType||'unknown',result.mediaCount||0);
      }catch{console.info('[Social regression]',sample.id,'UNEXPECTED_ERROR')}
    }})().catch(()=>{});
  }
  if(process.env.RUN_NEW_DOUYIN_DIAGNOSTIC==='1'){
    inspectMedia('https://v.douyin.com/KkEnJpE1HEA/','douyin')
      .then(result=>console.info('[New Douyin sample]',result.ok?'OK':result.error,result.detectedType||'unknown',result.mediaCount||0))
      .catch(()=>console.error('[New Douyin sample] UNEXPECTED_ERROR'));
  }
  if(process.env.RUN_SAMPLE_DIAGNOSTIC==='1'){
    // Render free has limited RAM and CPU. Running four yt-dlp subprocesses
    // concurrently causes false extraction failures; diagnose sequentially.
    (async()=>{
      for(const sample of sampleCases){
        try{
          const result=await inspectMedia(sample.url,sample.platform);
          console.info('[Four-link regression]',sample.id,result.ok?'OK':result.error,
            result.detectedType||'unknown',result.mediaCount||0);
        }catch{console.error('[Four-link regression]',sample.id,'UNEXPECTED_ERROR')}
      }
      console.info('[Four-link regression] COMPLETE');
    })().catch(()=>console.error('[Four-link regression] ERROR'));
  }
});
export {server,classify};
