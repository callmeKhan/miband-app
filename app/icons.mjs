import {execFileSync} from 'node:child_process';
const glyphs={
  right:'M35 103 V70 Q35 48 57 48 H102 M78 23 L103 48 L78 73',
  straight:'M64 104 V22 M36 50 L64 21 L92 50',
  slightRight:'M39 105 V83 Q39 69 53 55 L90 18 M56 18 H91 V53',
  uturn:'M91 103 V51 A27 27 0 0 0 37 51 V87 M15 66 L37 88 L59 66',
  finish:'M20 64 L50 94 L108 33',
  wait:'M64 25 L99 101 L64 83 L29 101 Z',
  round:'M65 110 V90 A31 31 0 1 1 93 71 M65 28 V13 M52 24 L65 11 L78 24',
  warn:'M64 26 V68 M64 96 L64 97',
  logo:'M64 26 L100 102 L64 82 L28 102 Z'
};
for(const [id,path] of Object.entries(glyphs)){
 const logo=id==='logo',color=logo?'#092120':id==='warn'?'#ffb65c':'#59f4c4';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 128 128">'+
 (logo?'<rect width="128" height="128" fill="#59f4c4"/>':'')+
 '<path d="'+path+'" stroke-linecap="round" stroke-linejoin="round" stroke="'+color+'" stroke-width="'+(logo?6:14)+'" fill="'+(logo?color:'none')+'"/></svg>';
 execFileSync('convert',['-background','black','png:-','-resize','112x112','-strip','PNG24:src/common/'+id+'.png'],{input:execFileSync('inkscape',['--pipe','--export-type=png','--export-background=black','--export-background-opacity=1','--export-filename=-'],{input:svg})});
 if(id==='right'||id==='slightRight')execFileSync('convert',['src/common/'+id+'.png','-flop','-strip','PNG24:src/common/'+id.replace('right','left').replace('Right','Left')+'.png']);
}
