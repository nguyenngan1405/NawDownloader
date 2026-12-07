// Preview-only extraction. Never return or fetch arbitrary media URLs.
export async function inspectMedia(inputUrl, platform) {
  if (platform !== 'tiktok') {
    return {ok:false,error:'INSPECTOR_NOT_CONFIGURED',message:'Nền tảng này chưa được tích hợp bộ phân tích.'};
  }
  let yt;
  try { ({default:yt}=await import('youtube-dl-exec')); }
  catch {return {ok:false,error:'EXTRACTOR_UNAVAILABLE',message:'Chưa cài đặt công cụ yt-dlp trên máy chủ.'};}
  let metadata;
  try {
    metadata=await yt(inputUrl,{
      dumpSingleJson:true, skipDownload:true, noWarnings:true,
      noPlaylist:true, noCheckCertificates:false, noCacheDir:true,
      ignoreErrors:false,
    }, {timeout:25000, maxBuffer:5*1024*1024});
  } catch {
    return {ok:false,error:'EXTRACTION_FAILED',message:'Không phân tích được đường dẫn; nội dung có thể bị giới hạn hoặc nền tảng thay đổi.'};
  }
  const entries=Array.isArray(metadata.entries)?metadata.entries:[metadata];
  const https=(s)=>typeof s==='string' && /^https:\/\/[^\s]+$/i.test(s)?s:null;
  const items=entries.filter(Boolean).slice(0,60).map((item,i)=>{
    const formats=Array.isArray(item.formats)?item.formats:[];
    const videos=formats.filter(f=>f.vcodec && f.vcodec!=='none' && f.height>0);
    const maxHeight=videos.length?Math.max(...videos.map(f=>Number(f.height)||0)):Number(item.height)||null;
    return {
      id:String(item.id||i+1).slice(0,100),
      index:i+1,
      title:String(item.title||metadata.title||'Media').slice(0,180),
      thumbnail:https(item.thumbnail)||https(item.thumbnails?.at?.(-1)?.url),
      kind:item.ext==='jpg'||item.ext==='png'||item.ext==='webp'?'image':'video',
      highestAvailableHeight:maxHeight,
      watermarkVerified:false,
      downloadable:false
    };
  });
  return {ok:true,platform,items,mediaCount:items.length,
    downloadReady:false,watermarkVerified:false,
    message:'Đã phân tích metadata, chưa xác minh được bản gốc không watermark. Không cấp đường dẫn tải.'};
}
