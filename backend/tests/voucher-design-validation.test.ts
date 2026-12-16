import assert from 'node:assert/strict';
import {test} from 'node:test';
import sharp from 'sharp';
import {readBoundedDesign,validateVoucherDesign} from '../src/lib/voucher-design-validation';
import {MAX_DESIGN_BYTES} from '../src/lib/voucher-design-file';

const design={version:1,name:'قالب تجريبي',size:{width:90,height:35},mode:'username-only',fit:'contain',items:[],background:null};
test('accept data-only design and real raster; reject invalid image bytes and dimensions',async()=>{
 assert.deepEqual(await validateVoucherDesign(design),{version:1,elementCount:0,image:null});
 const raster=await sharp({create:{width:180,height:70,channels:3,background:'#176e61'}}).png().toBuffer();
 const background={type:'image/png',base64:raster.toString('base64')};
 assert.deepEqual(await validateVoucherDesign({...design,background}),{version:1,elementCount:0,image:{width:180,height:70,type:'image/png'}});
 await assert.rejects(validateVoucherDesign({...design,background:{...background,base64:raster.subarray(0,8).toString('base64')}}));
 await assert.rejects(validateVoucherDesign({...design,background:{...background,type:'image/jpeg'}}));
 await assert.rejects(validateVoucherDesign({...design,background:{...background,url:'https://example.test'}}));
 await assert.rejects(validateVoucherDesign({...design,version:2}));
 const wide=await sharp({create:{width:8193,height:1,channels:3,background:'#ffffff'}}).png().toBuffer();
 await assert.rejects(validateVoucherDesign({...design,background:{type:'image/png',base64:wide.toString('base64')}}));
});
test('bounded request rejects invalid JSON and oversized stream without Content-Length',async()=>{
 const request=(body:string)=>new Request('http://localhost/',{method:'POST',body});
 assert.deepEqual(await readBoundedDesign(request(JSON.stringify(design))),design);
 await assert.rejects(readBoundedDesign(request('{')));
 await assert.rejects(readBoundedDesign(request(' '.repeat(MAX_DESIGN_BYTES+1))),{name:'RangeError',message:'size'});
});


import {parseTemplateSave, saveVoucherTemplate, voucherTemplateSaveFailure} from '../src/lib/voucher-template-save';
import type {PrismaClient} from '@prisma/client';

test('template save accepts Arabic name and package links, rejects oversized UTF-8 HTML and malformed input',()=>{
 const input={name:' ابو 3000 ',htmlTemplate:'<div>كرت</div>',visualConfig:{mode:'username-only'},backgroundImage:null,profileIds:['p1','p1'],isDefault:false};
 const parsed=parseTemplateSave(input,true);
 assert.equal(parsed.data.name,'ابو 3000');
 assert.deepEqual(parsed.ids,['p1']);
 assert.equal(parsed.data.backgroundImage,null);
 assert.throws(()=>parseTemplateSave({...input,htmlTemplate:'ا'.repeat(32768)},true),{code:'TEMPLATE_TOO_LARGE'});
 assert.throws(()=>parseTemplateSave({...input,profileIds:[123]},true),{code:'INVALID_TEMPLATE'});
 assert.throws(()=>parseTemplateSave({...input,name:'  '},true),{code:'INVALID_TEMPLATE'});
 assert.deepEqual(parseTemplateSave({isActive:false},false).data,{isActive:false});
});

test('template save reports known database causes without leaking raw errors',()=>{
 for(const [code,status,expected] of [['P2022',503,'TEMPLATE_SCHEMA_MISMATCH'],['P2021',503,'TEMPLATE_SCHEMA_MISMATCH'],['P2000',413,'TEMPLATE_TOO_LARGE'],['P2034',409,'TEMPLATE_CONFLICT'],['P2025',404,'TEMPLATE_NOT_FOUND']] as const){
  const result=voucherTemplateSaveFailure({code,message:'secret connection detail'});
  assert.equal(result.status,status);assert.equal(result.code,expected);
  assert.ok(!result.error.includes('secret'));
 }
});

test('save and package linking use the same transaction; a failed link rolls back creation and default changes',async()=>{
 let state={oldDefault:true,created:false,linked:false};
 let failLink=true;
 const db={
  async $transaction(callback:(tx:unknown)=>Promise<unknown>,options:unknown){
   assert.deepEqual(options,{isolationLevel:'Serializable'});
   const pending={...state};
   const tx={
    voucherTemplate:{
     updateMany:async()=>{pending.oldDefault=false;return {count:1};},
     create:async({data}: {data:{name:string}})=>{pending.created=true;assert.equal(data.name,'ابو 3000');return {id:'new'};},
     findUniqueOrThrow:async()=>({id:'new',name:'ابو 3000',profiles:[{id:'p1',name:'3000'}]}),
    },
    hotspotProfile:{
     count:async()=>1,
     updateMany:async()=>{if(failLink)throw new Error('fixture link failure');pending.linked=true;return {count:1};},
    },
   };
   const result=await callback(tx);
   state=pending;
   return result;
  },
 } as unknown as Pick<PrismaClient,'$transaction'>;
 const input={name:'ابو 3000',htmlTemplate:'<div>كرت</div>',isDefault:true,profileIds:['p1']};
 await assert.rejects(saveVoucherTemplate(db,input),/fixture link failure/);
 assert.deepEqual(state,{oldDefault:true,created:false,linked:false});
 failLink=false;
 const result=await saveVoucherTemplate(db,input);
 assert.equal(result.id,'new');
 assert.deepEqual(state,{oldDefault:false,created:true,linked:true});
});
