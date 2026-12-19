// Transcribed from the user's prior verification certificates (cover + results).
// No instrument serial numbers, signatures, measurement readings or environmental data.
// Numeric suffix zero padding is only normalized within the SAME location prefix.
import {normalizedAsset} from './certificateLocations.js';
export const AOE_REFERENCE_SETS={
  Kerman:'M1 SINIFI KÜTLE SETİ — BAYKON\nSeri No: 9015\nSertifika No: 905807\nİzlenebilirlik: AB-0017-K',
  Metroloji:'M1 KÜTLE SETİ — BAYKON\nSeri No: 4086..4102\nSertifika No: 24-15209\nİzlenebilirlik: AB-0093-K\n\nM1 KÜTLE SETİ — BAYKON\nSeri No: 1258 - 1259\nSertifika No: 24-15211\nİzlenebilirlik: AB-0093-K'
};
// asset, firm, manufacturer, model, capacity in grams, resolution, [reference, tolerance] × 2.
const entries=[
 ['AOE051','Metroloji','Cas','',1000000,'200',[100000,'200'],[700000,'600']],
 ['ESB-AOE15','Metroloji','Cas','SWI',10000,'2',[100,'2'],[5000,'4']],
 ['ESB-AOE18','Metroloji','Cas','SWI',10000,'2',[100,'2'],[5000,'4']],
 ['IST-AOE04','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['IST-AOE026','Kerman','Cas','SWII',5000,'1',[100,'1'],[2500,'2']],
 ['IST-AOE048','Kerman','Cas','SWII',3000,'0,5 / 1',[10,'1'],[1500,'2']],
 ['IST-AOE05','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['IST-AOE06','Metroloji','Cas','-',600,'0,1',[10,'0,1'],[300,'0,2']],
 ['IST-AOE068','Kerman','Cas','SWII',3000,'0,5 / 1',[10,'1'],[1500,'2']],
 ['IST-AOE071','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['IST-AOE078','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['IST-AOE093','Kerman','Cas','SWII',15000,'2 / 5',[500,'5'],[7500,'10']],
 ['IST-AOE11','Kerman','Cas','SWII',5000,'1',[100,'1'],[2500,'2']],
 ['IST-AOE25','Kerman','Cas','SWII',15000,'2 / 5',[500,'5'],[7500,'10']],
 ['IST-AOE28','Kerman','CAS','SWI',10000,'2',[100,'2'],[5000,'4']],
 ['IST-AOE50','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['SAW2-AOE027','Metroloji','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'3']],
 ['SAW2-AOE44','Metroloji','Cas','SWII',15000,'2 / 5',[500,'2'],[7500,'10']],
 ['SAW2-AOE050','Metroloji','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'3']],
 // Earlier consistent certificates, already supplied by the user.
 ['ADB-AOE29','Kerman','Cas','SWII',6000,'1 / 2',[100,'1'],[3000,'2']],
 ['ESB-AOE30','Metroloji','Cas','SWII',15000,'2 / 5',[500,'2'],[7500,'10']],
 ['IST-AOE12','Kerman','Radwag','WLC 2.X2',2000,'0,01',[5,'0,1'],[1000,'0,2']]
];
export const AOE_CATALOG=entries.map(([asset,firm,manufacturer,model,capacity,resolution,...points])=>({asset,firm,manufacturer,model,capacity,resolution:resolution.replace(/\s*\/\s*/g,' / ')+' g',points,reference:AOE_REFERENCE_SETS[firm]}));
export const aoeAssetKey=value=>normalizedAsset(value).replace(/\s+/g,'').replace(/(AOE)[-_]?0*(\d+)$/,'$1$2');
export const catalogDevice=asset=>AOE_CATALOG.find(e=>aoeAssetKey(e.asset)===aoeAssetKey(asset))||null;
