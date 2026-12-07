// Safe resolution of public share links. Never follow a redirect outside approved domains.
const allowed={
 tiktok:new Set(['vt.tiktok.com','vm.tiktok.com','www.tiktok.com','tiktok.com','m.tiktok.com']),
 douyin:new Set(['v.douyin.com','www.douyin.com','douyin.com','m.douyin.com','www.iesdouyin.com','iesdouyin.com'])
};
export function parseShareUrl(value, platform){
 let url;try{url=new URL(value)}catch{return null}
 if(url.protocol!=='https:'||url.username||url.password||url.port||!allowed[platform]?.has(url.hostname.toLowerCase()))return null;
 return url;
}
export function classifySharePath(url,platform){
 let u;try{u=new URL(url)}catch{return 'unknown'}
 if(platform==='tiktok'){
   if(/^\/@[^/]+\/photo\/\d+/.test(u.pathname))return 'image';
   if(/^\/@[^/]+\/video\/\d+/.test(u.pathname))return 'video';
 }
 if(platform==='douyin'){
   if(/\/(note|image|slides|photo)\//.test(u.pathname))return 'image';
   if(/\/(video|share\/video)\//.test(u.pathname))return 'video';
 }
 return 'unknown';
}
export async function resolveShareLink(value,platform,fetcher=fetch){
 let current=parseShareUrl(value,platform);
 if(!current)return {ok:false,error:'UNSUPPORTED_URL'};
 let shortened=platform==='tiktok'?['vt.tiktok.com','vm.tiktok.com'].includes(current.hostname):
   current.hostname==='v.douyin.com';
 if(!shortened)return {ok:true,url:current.origin+current.pathname,shortLink:false,detectedType:classifySharePath(current.href,platform)};
 const originalHost=current.hostname;
 const history=new Set();
 for(let i=0;i<6;i++){
  if(history.has(current.href))return {ok:false,error:'SHORT_LINK_REDIRECT_LOOP'};
  history.add(current.href);
  let response;
  try{response=await fetcher(current.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),
    headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1','accept':'text/html,application/xhtml+xml'}})}
  catch{return {ok:false,error:'SHORT_LINK_NETWORK_FAILED'} }
  if(response.status>=300&&response.status<400){
    let redirected;try{redirected=new URL(response.headers.get('location'),current)}catch{return {ok:false,error:'SHORT_LINK_INVALID_REDIRECT'}}
    current=parseShareUrl(redirected.href,platform);
    if(!current)return {ok:false,error:'SHORT_LINK_UNSAFE_REDIRECT'};
    if(current.hostname!==originalHost)return {ok:true,url:current.origin+current.pathname,shortLink:true,detectedType:classifySharePath(current.href,platform)};
    continue;
  }
  return {ok:false,error:'SHORT_LINK_NO_REDIRECT',httpStatus:response.status};
 }
 return {ok:false,error:'SHORT_LINK_TOO_MANY_REDIRECTS'};
}
