// Kullanıcının sertifika konum listesi. Kodlar seçimde gösterilir, PDF'e yazılmaz.
export const CERTIFICATE_LOCATIONS=[
  {code:'SAW2',address:'THY DO & CO İkram Hizmetleri Orhanlı Tuzla'},
  {code:'ESB',address:'THY DO & CO İkram Hizmetleri Esenboğa Havalimanı Ankara'},
  {code:'IST',address:'THY DO & CO İKRAM HİZMETLERİ İSTANBUL HAVALİMANI'},
  {code:'ADB',address:'THY DO & CO İKRAM HİZMETLERİ ADNAN MENDERES HAVALİMANI'},
  {code:'',address:'THY DO & CO İkram Hizmetleri Atatürk Havalimanı'},
  {code:'AYT',address:'Antalya Havalimanı A Kapısı Muratpaşa / Antalya'},
  {code:'ML',address:'Maın Lounge İstanbul Havalimanı Arnavutköy / İstanbul - Avrupa'}
];
export const normalizedAsset=value=>String(value??'').trim().toUpperCase().replace(/İ/g,'I').replace(/[–—]/g,'-');
export function cleanLocation(value){
  const s=String(value??'').trim();
  return s.replace(/^\((?:SAW2|ESB|IST|İST|ADB|AYT|ML)\)\s*/i,'');
}
export function locationFor(asset,legacy={}){
  const code=normalizedAsset(asset),prefix=code.split(/[\s_-]+/)[0];
  const match=CERTIFICATE_LOCATIONS.find(x=>x.code&&x.code===prefix);
  // Yeni liste önceliklidir; özel JSON'daki önceden tanımlı ek kodlar da bilinen konumlardır.
  return cleanLocation(match?.address||legacy[code]||legacy[prefix]||'');
}
export function resolveCertificateLocation(device,options={}){
  const {batch={},deviceOverride={},defaults={}}=options;
  if(Object.hasOwn(deviceOverride,'location'))return cleanLocation(deviceOverride.location);
  // Boş ortak alan, her cihazın kendi kayıtlı/otomatik konumunu kullanır.
  const common=cleanLocation(batch.location);
  if(common)return common;
  return cleanLocation(device.location)||locationFor(device.asset,defaults.locations);
}
