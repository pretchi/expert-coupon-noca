(()=>{'use strict';
async function loadCollection(url,field,ids){
 const response=await fetch(url,{headers:{accept:'application/json'},cache:'default'});
 if(!response.ok)throw Error('Index indisponible ('+response.status+'): '+url);
 const index=await response.json(),storage=index.indexed_storage;
 if(!storage||storage.format!=='indexed-match-collections-v1')return {index,value:index[field]??(field==='predictions'?[]:{})};
 const descriptor=storage.collections?.[field];
 if(!descriptor)throw Error('Collection absente de l’index : '+field);
 const requested=Array.isArray(ids)?[...new Set(ids.map(String))]:descriptor.order;
 const shardForId=new Map((descriptor.order||[]).map((id,index)=>[String(id),descriptor.shards[Math.floor(index/descriptor.chunk_size)]]));
 const names=[...new Set(requested.map(id=>shardForId.get(id)).filter(Boolean))];
 const prefix=url.slice(0,url.lastIndexOf('/')+1)+storage.directory+'/'+field.replaceAll('.','__')+'/';
 const loaded=await Promise.all(names.map(async name=>{
  const result=await fetch(prefix+name,{headers:{accept:'application/json'},cache:'default'});
  if(!result.ok)throw Error('Fragment indisponible ('+result.status+'): '+name);
  return result.json();
 }));
 const records=new Map();
 for(const rows of loaded)for(const row of rows)records.set(String(row.id),row.value);
 if(descriptor.kind==='array'){
  const order=requested;
  return {index,value:order.filter(id=>records.has(id)).map(id=>records.get(id))};
 }
 const value={};
 for(const id of requested)if(records.has(id))value[id]=records.get(id);
 return {index,value};
}
window.ExpertCouponIndexedData=Object.freeze({loadCollection});
})();