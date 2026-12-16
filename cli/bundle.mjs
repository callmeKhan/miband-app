import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const result=await build({
 entryPoints:{'bin/main':'src/main.ts','test':'test/phase1.test.ts'},
 bundle:true,platform:'node',format:'esm',target:'node22',outdir:'dist',outExtension:{'.js':'.mjs'},
 banner:{js:'// TurnBand CLI • AGPL-3.0-or-later • see LICENSE, NOTICE.md and THIRD-PARTY.txt\nimport {createRequire as nodeRequire} from "node:module";const require=nodeRequire(import.meta.url);'},
 metafile:true
});
const deps=new Set();
for (const path of Object.keys(result.metafile.inputs)) {
 const m=path.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//);if(m)deps.add(m[1]);
}
const notice=[...deps].sort().map(name=>{
 const base='node_modules/'+name+'/';
 return name+' '+JSON.parse(readFileSync(base+'package.json','utf8')).version+'\n'+readFileSync(base+'LICENSE','utf8');
});
writeFileSync('THIRD-PARTY.txt',notice.join('\n\n'));
