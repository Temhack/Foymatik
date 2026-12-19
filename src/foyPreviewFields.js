import {updateScaleProfile} from './deviceHelpers.js';

// Fields are registered by the canvas renderer, at the same coordinates as the printed values.
export function previewField(target,label,value,x,y,w,h,options={}){
  return {...target,id:[target.scope,target.deviceId||'common',target.key,target.index??'',target.column||''].join(':'),label,value,x,y,w,h,inputType:'text',...options};
}
export function devicePreviewField(device,key,label,value,x,y,w,h,options={}){
  const {index,column,...rest}=options;
  return previewField({scope:'device',deviceId:device.id,key,index,column},label,value,x,y,w,h,{deviceLabel:device.asset||'Cihaz',...rest});
}
export function recordPreviewField(key,label,value,x,y,w,h,options={}){
  return previewField({scope:'record',key},label,value,x,y,w,h,options);
}
const RECORD_KEYS=new Set(['title','date','customer','operator','reference','notes']);
const DEVICE_KEYS=new Set(['asset','date','reference','operator','notes','brand','serial','location','range','resolution','repeatLoad','eccentricLoad']);
const ARRAY_KEYS=new Set(['loads','adjusted','repeat','eccentric']);
const string=v=>String(v??'');

// A preview edit is a real record update, never a painted-over value in the exported image.
export function applyPreviewValue(record,field,value){
  if(!record||!field)return record;
  if(field.scope==='record'){
    if(field.key==='header'){
      if(!value||typeof value!=='object')return record;
      return {...record,date:string(value.date),customer:string(value.customer)};
    }
    if(!RECORD_KEYS.has(field.key))return record;
    return {...record,[field.key]:string(value)};
  }
  if(field.scope!=='device')return record;
  const index=record.devices.findIndex(d=>d.id===field.deviceId);
  if(index<0)return record;
  const device=record.devices[index],v=string(value),key=field.key;
  let next;
  if(key==='measurement'){
    const i=field.index;
    if(!Number.isInteger(i)||i<0||i>=device.measurements.length||!['ref','reading'].includes(field.column))return record;
    next={...device,measurements:device.measurements.map((m,n)=>n===i?{...m,[field.column]:v}:m)};
  }else if(ARRAY_KEYS.has(key)&&record.type==='scale'){
    const i=field.index;
    if(!Number.isInteger(i)||i<0||i>=5)return record;
    const values=Array.from({length:5},(_,n)=>n===i?v:string(device[key]?.[n]));
    next={...device,[key]:values};
    if(key==='loads')next._scaleManual={...device._scaleManual,loads:Array.from({length:5},(_,n)=>n===i||!!device._scaleManual?.loads?.[n])};
  }else if(DEVICE_KEYS.has(key)){
    next={...device,[key]:key==='asset'?v.toUpperCase():v};
    if(record.type==='scale'){
      if(key==='range'||key==='resolution')Object.assign(next,updateScaleProfile(device,next.range||'',next.resolution||'')||{});
      if(key==='repeatLoad'||key==='eccentricLoad')next._scaleManual={...device._scaleManual,[key]:true};
    }
  }else return record;
  return {...record,devices:record.devices.map((d,i)=>i===index?next:d)};
}
