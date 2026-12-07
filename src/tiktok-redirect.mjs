const trusted=new Set(['vt.tiktok.com','vm.tiktok.com','www.tiktok.com','tiktok.com','m.tiktok.com']);
export function safeTikTokRedirect(url) {
  let u;
  try{u=new URL(url)}catch{return null}
  if(u.protocol!=='https:'||!trusted.has(u.hostname.toLowerCase())||u.username||u.password||u.port)return null;
  return u;
}
export async function expandTikTokShortLink(value, fetcher=fetch) {
  let url=safeTikTokRedirect(value);
  if(!url)return {ok:false,error:'UNSUPPORTED_URL'};
  if(!['vt.tiktok.com','vm.tiktok.com'].includes(url.hostname.toLowerCase()))return {ok:true,url:url.href,shortLink:false};
  for(let i=0;i<5;i++){
    let r;
    try {r=await fetcher(url.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'}})}
    catch{return {ok:false,error:'SHORT_LINK_NETWORK_FAILED',message:'Không kết nối được liên kết rút gọn TikTok.'}}
    if(r.status>=300&&r.status<400){
      const location=r.headers.get('location');
      if(!location)return {ok:false,error:'SHORT_LINK_MISSING_REDIRECT'};
      let candidate;
      try{candidate=new URL(location,url)}catch{return {ok:false,error:'SHORT_LINK_INVALID_REDIRECT'}}
      url=safeTikTokRedirect(candidate.href);
      if(!url)return {ok:false,error:'SHORT_LINK_UNSAFE_REDIRECT'};
      if(!['vt.tiktok.com','vm.tiktok.com'].includes(url.hostname.toLowerCase()))
        return {ok:true,url:url.origin+url.pathname,shortLink:true};
      continue;
    }
    // Don't read HTML bodies or pass a potentially untrusted page to the extractor.
    return {ok:false,error:'SHORT_LINK_NO_REDIRECT',httpStatus:r.status,message:'TikTok không chuyển hướng sang bài đăng gốc.'};
  }
  return {ok:false,error:'SHORT_LINK_TOO_MANY_REDIRECTS'};
}
