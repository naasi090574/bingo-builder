import sharp from 'sharp';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const root = process.argv[2];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const imageLimit = runInNewContext(await readFile(new URL('../cards.js',import.meta.url),'utf8') + '\nbingoImageLimit');
const variants = new Map();
const png = Buffer.from([137,80,78,71,13,10,26,10]);

async function convert(hash, limit) {
  const input = await readFile(join(root,'media',hash+'.bin'));
  if (!input.subarray(0,8).equals(png) || digest(input)!==hash) return null;
  // Never flatten animated PNG. Only inspect chunk headers before the first IDAT.
  for (let i=8; i+12<=input.length; i+=12+input.readUInt32BE(i)) {
    const tag=input.toString('ascii',i+4,i+8);
    if (tag==='acTL') return null;
    if (tag==='IDAT') break;
  }
  const image = sharp(input,{limitInputPixels:32000000,failOn:'warning'});
  const info = await image.metadata();
  if (info.format!=='png' || info.pages>1 || info.orientation>1 || info.hasProfile) return null;
  // Keep the exact aspect ratio of legacy graphics used to position labels.
  const longest = Math.max(info.width,info.height);
  if (longest > limit) {
    let a=info.width, b=info.height;
    while (b) [a,b]=[b,a%b];
    const factor=Math.ceil(limit*a/longest);
    if (factor<a) image.resize(info.width/a*factor,info.height/a*factor);
  }
  const {data,info:raw} = await image.ensureAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true});
  const bytes = await sharp(data,{raw}).webp({quality:96,alphaQuality:100,smartSubsample:true}).toBuffer();
  if (bytes.length >= input.length) return null;
  const check = await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if (check.info.width!==raw.width || check.info.height!==raw.height || check.data.length!==data.length) return null;
  for (let i=3;i<data.length;i+=4) if (data[i]!==check.data[i]) return null;
  const key = digest(bytes);
  await writeFile(join(root,'media',key+'.bin'),bytes);
  return {hash:key,size:bytes.length,type:'image/webp'};
}

let saved=0;
for (const name of await readdir(root)) {
  if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
  const path=join(root,name);
  const snapshot=JSON.parse((await readFile(path,'utf8')).trimStart());
  const {data,assets}=snapshot.manifest;
  if (data.gameType==='dobble') continue;
  const limits=new Map();
  function visit(value,role) {
    if (!value || typeof value!=='object' || value.$pixels) return;
    if (Number.isInteger(value.$asset)) {
      const i=value.$asset;
      if (assets[i]?.type==='image/png') limits.set(i,Math.max(limits.get(i)||0,imageLimit(role,data.appearance.layout)));
      return;
    }
    for (const [k,v] of Object.entries(value)) visit(v,role);
  }
  for(const [role,file] of Object.entries(data.appearance.artwork??{})) visit(file,role);
  visit(data.appearance.background,'background');
  visit(data.cards,'card');
  visit(data.tokens,'token');
  visit(data.avatars,'avatar');
  visit(data.tasks,'task');
  const webp={};
  for (const [i,limit] of limits) {
    const hash=snapshot.hashes[i];
    if (!/^[a-f0-9]{64}$/.test(hash)) continue;
    const key=hash+':'+limit;
    if (!variants.has(key)) {
      try { variants.set(key,await convert(hash,limit)); }
      catch { console.warn('Using original PNG after conversion failure'); variants.set(key,null); }
    }
    const variant=variants.get(key);
    if (variant) { webp[i]=variant; saved+=assets[i].size-variant.size; }
  }
  if (Object.keys(webp).length) await writeFile(path,JSON.stringify({...snapshot,webp}));
}
console.log('WebP transfer savings in bytes:',saved);
