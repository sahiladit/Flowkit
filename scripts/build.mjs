import {cpSync,mkdirSync,rmSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
rmSync('dist',{recursive:true,force:true});mkdirSync('dist',{recursive:true});cpSync('public','dist',{recursive:true});
execFileSync(process.platform==='win32'?'tsc.cmd':'tsc',[],{stdio:'inherit',shell:process.platform==='win32'});
const walk=(dir)=>readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(`${dir}/${x.name}`):[`${dir}/${x.name}`]);
const files=walk('dist').filter(x=>!x.endsWith('/sw.js')&&!x.endsWith('/_headers'));const version=createHash('sha256');for(const f of files)version.update(readFileSync(f));
writeFileSync('dist/sw.js',`const CACHE='flowkit-${version.digest('hex').slice(0,12)}';const ASSETS=${JSON.stringify(['./',...files.map(x=>'./'+x.slice(5))])};\n`+readFileSync('public/sw.js','utf8'));
