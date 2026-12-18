// İmzalar/kaşeler yalnızca kullanıcının tarayıcısında tutulur. Ağ isteği yapılmaz.
const DB='foymatik-private-artwork-v1', STORAGE='profiles';
const isPicture=value=>typeof value==='string' && value.length<=1500000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
export function validateArtworkPack(pack){
  if(pack?.format!=='foymatik-approved-artwork-v1'||!Array.isArray(pack.profiles)||pack.profiles.length<1||pack.profiles.length>30)throw Error('Geçerli Föymatik imza/kaşe ayar dosyası değil.');
  const ids=new Set();
  return pack.profiles.map(p=>{
    if(!p||!['Kerman','Metroloji'].includes(p.firm)||typeof p.id!=='string'||p.id.length>100||ids.has(p.id))throw Error('Geçersiz firma veya imza profili.');
    ids.add(p.id);
    for(const key of ['seal','verifier','approver'])if(!isPicture(p[key]))throw Error('Şablonda eksik ya da geçersiz imza/kaşe görseli var.');
    for(const key of ['category','source','verifierName','approverName'])if(typeof p[key]!=='string'||!p[key].trim()||p[key].length>200)throw Error('İmza profilinin bilgileri eksik.');
    const {id,firm,category,source,verifierName,approverName,seal,verifier,approver}=p;
    return {id,firm,category,source,verifierName,approverName,seal,verifier,approver};
  });
}
export async function readArtworkFile(file){
  if(!file||file.size>10000000)throw Error('En fazla 10 MB boyutunda ayar dosyası seç.');
  try{return validateArtworkPack(JSON.parse(await file.text()));}
  catch(e){throw Error(e.message||'Ayar dosyası okunamadı.');}
}
function dbTask(mode,action){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(STORAGE);
    request.onerror=()=>reject(Error('Tarayıcıda özel imza deposu açılamadı.'));
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction(STORAGE,mode),store=tx.objectStore(STORAGE);
      let result;
      try{const op=action(store);op.onsuccess=()=>{result=op.result;};}
      catch(e){db.close();reject(e);return;}
      tx.oncomplete=()=>{db.close();resolve(result);};
      tx.onerror=tx.onabort=()=>{db.close();reject(Error('Özel imza deposu işlemi tamamlanamadı.'));};
    };
  });
}
export async function loadArtworkProfiles(){
  const pack=await dbTask('readonly',s=>s.get('pack'));
  return pack?validateArtworkPack(pack):[];
}
export async function saveArtworkProfiles(profiles){
  const pack={format:'foymatik-approved-artwork-v1',profiles};
  validateArtworkPack(pack);
  await dbTask('readwrite',s=>s.put(pack,'pack'));
}
export async function clearArtworkProfiles(){await dbTask('readwrite',s=>s.delete('pack'));}
export function preferredArtwork(profiles,firm,category){
  const aliases=category==='Terazi'||category==='AOE'?['Terazi','AOE']:category==='Lazer Termometre'?['DT']:[category];
  return profiles.find(p=>p.firm===firm&&aliases.includes(p.category))?.id||'';
}
