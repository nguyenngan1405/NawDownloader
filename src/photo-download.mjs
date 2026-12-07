// Safe gallery packaging. Source URLs must come from fresh platform inspection,
// not from client parameters. Original imagePost sources are distinct from preview.
import {inspectMedia} from './inspect.mjs';
const CDN=['tiktokcdn.com','tiktokcdn-us.com','tiktokcdn-eu.com','byteimg.com','douyincdn.com','douyincdn.cn','douyinpic.com','douyinpic.cn','snssdk.com'];
const MAX_SINGLE=8*1024*1024,MAX_TOTAL=28*1024*1024;
const imageTypes=new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);
let busy=false;
export class PhotoDownloadError extends Error{constructor(code,message,status=422){super(message);this.code=code;this.status=status}}
export function allowedImageSource(source){
 let url;try{url=new URL(source)}catch{return false}
 return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
   CDN.some(domain=>url.hostname===domain||url.hostname.endsWith('.'+domain));
}
function crc32(bytes){
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 return (crc^0xffffffff)>>>0;
}
export function buildZip(files){
 const local=[],central=[];let offset=0;
 for(const {name,data} of files){
  const filename=Buffer.from(name,'utf8');
  const checksum=crc32(data);
  const first=Buffer.alloc(30);first.writeUInt32LE(0x04034b50,0);
  first.writeUInt16LE(20,4);first.writeUInt16LE(0,6);first.writeUInt16LE(0,8);
  first.writeUInt32LE(checksum,14);first.writeUInt32LE(data.length,18);
  first.writeUInt32LE(data.length,22);first.writeUInt16LE(filename.length,26);
  local.push(first,filename,data);
  const header=Buffer.alloc(46);header.writeUInt32LE(0x02014b50,0);
  header.writeUInt16LE(20,4);header.writeUInt16LE(20,6);
  header.writeUInt32LE(checksum,16);header.writeUInt32LE(data.length,20);
  header.writeUInt32LE(data.length,24);header.writeUInt16LE(filename.length,28);
  header.writeUInt32LE(offset,42);central.push(header,filename);
  offset+=first.length+filename.length+data.length;
 }
 const centralSize=central.reduce((n,b)=>n+b.length,0);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);
 end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);
 end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
function sniffImage(bytes,contentType){
 if(contentType==='image/jpeg'&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'jpg';
 if(contentType==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(contentType==='image/webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp';
 return null;
}
export async function preparePhotoDownload(url,platform,indices,{inspect=inspectMedia,fetcher=fetch}={}){
 if(!['tiktok','douyin'].includes(platform))
  throw new PhotoDownloadError('PHOTO_PLATFORM_UNSUPPORTED','Chưa hỗ trợ tải album của nền tảng này.');
 if(busy)throw new PhotoDownloadError('PHOTO_BUSY','Máy chủ miễn phí đang tải một album khác.',429);
 if(!Array.isArray(indices)||!indices.length||
    indices.some(n=>!Number.isInteger(n)||n<1)||new Set(indices).size!==indices.length)
  throw new PhotoDownloadError('PHOTO_SELECTION_INVALID','Danh sách ảnh được chọn không hợp lệ.');
 busy=true;
 try{
  const result=await inspect(url,platform);
  if(!result.ok||!result.items?.length)
   throw new PhotoDownloadError('PHOTO_INSPECTION_FAILED','Không lấy lại được danh sách ảnh từ bài đăng.');
  const selected=indices.map(index=>result.items.find(x=>x.index===index&&x.kind==='image'));
  if(selected.some(x=>!x))
   throw new PhotoDownloadError('PHOTO_SELECTION_CHANGED','Danh sách ảnh đã thay đổi, hãy phân tích lại.');
  // A first-party TikTok imagePost.imageURL is the post's source photo,
  // not its preview. Do not require an imaginary platform watermark flag.
  // Do not allow thumbnail-only records or client-supplied media URLs.
  if(selected.some(x=>!(x.watermarkVerified===true&&x.downloadable===true) &&
      !(platform==='tiktok'&&x.originalSourceKind==='imagePost.imageURL'&&
        x.downloadable===true&&allowedImageSource(x.originalUrl)) &&
      !(platform==='douyin'&&x.originalSourceKind==='douyin-post-image'&&
        x.downloadable===true&&allowedImageSource(x.originalUrl))))
   throw new PhotoDownloadError('PHOTO_ORIGINAL_UNAVAILABLE',
    'Bài đăng chưa cung cấp ảnh gốc phù hợp; không dùng ảnh thu nhỏ để thay thế.');
  let total=0;const files=[];
  for(const photo of selected){
   // The original (not preview) URL must be explicitly supplied by a verified resolver.
   let url=photo.originalUrl;
   if(!allowedImageSource(url))throw new PhotoDownloadError('PHOTO_SOURCE_NOT_ALLOWED','Nguồn ảnh không được cho phép.');
   let response;
   for(let hop=0;hop<3;hop++){
    response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(11000),
     headers:{accept:'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8'}});
    if(response.status<300||response.status>=400)break;
    const redirected=new URL(response.headers.get('location'),url);
    if(!allowedImageSource(redirected.href))
     throw new PhotoDownloadError('PHOTO_REDIRECT_DENIED','Nguồn ảnh chuyển hướng không an toàn.');
    url=redirected.href;
   }
   if(!response.ok)throw new PhotoDownloadError('PHOTO_FETCH_FAILED','Không lấy được ảnh gốc đã xác minh.');
   const contentType=String(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   if(!imageTypes.has(contentType))throw new PhotoDownloadError('PHOTO_CONTENT_INVALID','Máy chủ nguồn không trả tệp ảnh.');
   let size=0;const chunks=[];
   for await(const chunk of response.body){
    size+=chunk.length;if(size>MAX_SINGLE||total+size>MAX_TOTAL)
     throw new PhotoDownloadError('PHOTO_SIZE_LIMIT','Ảnh hoặc album vượt dung lượng miễn phí.');
    chunks.push(Buffer.from(chunk));
   }
   const data=Buffer.concat(chunks),ext=sniffImage(data,contentType);
   if(!ext)throw new PhotoDownloadError('PHOTO_SIGNATURE_INVALID','Định dạng ảnh không hợp lệ.');
   total+=data.length;
   files.push({name:'NawDownloader-'+String(photo.index).padStart(2,'0')+'.'+ext,data,ext});
  }
  if(files.length===1)return {data:files[0].data,mime:'image/'+(files[0].ext==='jpg'?'jpeg':files[0].ext),filename:files[0].name};
  return {data:buildZip(files),mime:'application/zip',filename:'NawDownloader-album.zip'};
 }finally{busy=false}
}

// One-image endpoint for iPhone Photos sharing. The client processes any album
// length sequentially, without building a huge ZIP or exceeding Render RAM.
export async function prepareSinglePhotoDownload(url,platform,index,opts={}){
 if(!Number.isInteger(index)||index<1)throw new PhotoDownloadError('PHOTO_SELECTION_INVALID','Chỉ số ảnh không hợp lệ.');
 return preparePhotoDownload(url,platform,[index],opts);
}
