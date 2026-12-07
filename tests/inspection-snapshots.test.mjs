import test from 'node:test';
import assert from 'node:assert/strict';
import {saveInspection,getInspection} from '../src/inspection-snapshots.mjs';
const url='https://v.douyin.com/mV07FRFJKe4/';
const data={ok:true,items:Array.from({length:34},(_,i)=>({index:i+1,kind:'image',originalSourceKind:'douyin-post-image',originalUrl:'https://p16.douyinpic.com/'+i+'.jpg'}))};
test('Douyin 34-photo preview session preserves all 34 sources across download requests',()=>{
 const token=saveInspection(url,'douyin',data,1000);
 assert.equal(typeof token,'string');
 const result=getInspection(token,url,'douyin',1001);
 assert.equal(result.items.length,34);
 assert.equal(result.items[33].index,34);
});
test('session cannot be reused for another link or platform',()=>{
 const token=saveInspection(url,'douyin',data,1000);
 assert.equal(getInspection(token,'https://v.douyin.com/SIMSCNLrLEg/','douyin',1001),null);
 assert.equal(getInspection(token,url,'tiktok',1001),null);
 assert.equal(getInspection(token,url,'douyin',1000+21*60*1000),null);
});
test('refuse arbitrary user identifiers and unsuccessful inspections',()=>{
 assert.equal(getInspection('invalid',url,'douyin'),null);
 assert.equal(saveInspection(url,'douyin',{ok:false,items:[]}),null);
});
