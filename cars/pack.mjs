// Wraps each cars/*.glb as cars/*.glb.js so the page can load it when opened straight from disk (file://),
// where fetch() is blocked but a classic <script> still loads. Run after changing any .glb:  node cars/pack.mjs
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.glb'))){
  const b64=fs.readFileSync(path.join(dir,f)).toString('base64');
  fs.writeFileSync(path.join(dir,f+'.js'),`__carBin(${JSON.stringify('cars/'+f)},"${b64}");\n`);console.log(f,(b64.length/1e6).toFixed(2)+' MB')}
