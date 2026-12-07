// Deterministic, metadata-only ranking. No video URL is exposed for download.
export function summarizeFormats(formats = []) {
  if (!Array.isArray(formats)) return [];
  return formats.filter(f => f && f.vcodec && f.vcodec !== 'none').slice(0,100).map(f => {
    const note=String(f.format_note||'').slice(0,90);
    const id=String(f.format_id||'').slice(0,90);
    const negative=/(watermarked|watermark|with logo|has logo)/i.test(note+' '+id);
    const height=Number.isFinite(Number(f.height))&&Number(f.height)>0?Number(f.height):null;
    const width=Number.isFinite(Number(f.width))&&Number(f.width)>0?Number(f.width):null;
    const fps=Number.isFinite(Number(f.fps))&&Number(f.fps)>0?Number(f.fps):null;
    const bitrate=Number.isFinite(Number(f.tbr))&&Number(f.tbr)>0?Number(f.tbr):null;
    return {
      formatId:id,formatNote:note,height,width,fps,bitrateKbps:bitrate,
      extension:String(f.ext||'unknown').slice(0,12),
      watermarkStatus:negative?'marked_watermarked':'unverified',
      downloadable:false
    };
  }).sort((a,b)=>
    Number(a.watermarkStatus==='marked_watermarked')-Number(b.watermarkStatus==='marked_watermarked') ||
    (b.height||0)-(a.height||0) ||
    (b.fps||0)-(a.fps||0) ||
    (b.bitrateKbps||0)-(a.bitrateKbps||0)
  );
}
