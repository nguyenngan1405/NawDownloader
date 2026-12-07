import {randomUUID} from 'node:crypto';
// Short-lived server-side inspection sessions. The browser receives only an
// opaque id, not a media URL; downloads use the previously inspected list.
const sessions=new Map();
const TTL=20*60*1000,MAX_SESSIONS=100;
export function saveInspection(url,platform,result,now=Date.now()){
 if(!result?.ok||!Array.isArray(result.items)||!result.items.length)return null;
 for(const [id,item] of sessions)if(item.expires<=now)sessions.delete(id);
 while(sessions.size>=MAX_SESSIONS)sessions.delete(sessions.keys().next().value);
 const id=randomUUID();
 sessions.set(id,{url,platform,result,expires:now+TTL});
 return id;
}
export function getInspection(id,url,platform,now=Date.now()){
 if(typeof id!=='string'||id.length>64)return null;
 const session=sessions.get(id);
 if(!session)return null;
 if(session.expires<=now){sessions.delete(id);return null}
 if(session.url!==url||session.platform!==platform)return null;
 return session.result;
}
