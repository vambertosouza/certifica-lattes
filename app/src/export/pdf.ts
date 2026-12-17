/** Guia em PDF (portado da 1.0.0). */
// @ts-nocheck -- código portado da 1.0, coberto pelos testes do modelo do guia
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AVISO, AVISO_INDEPENDENTE, type GuideEntry } from '@cl/shared';
import { APP_VERSION, nowBR } from '../state';

const pdfSafe = (s: unknown) => String(s??'').replace(/[“”„]/g,'"').replace(/[‘’‚]/g,"'").replace(/[–—]/g,'-').replace(/…/g,'...').replace(/[›→]/g,'>').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g,'');
export function buildPDF(model: GuideEntry[]): Blob {
  const doc: any = new jsPDF({unit:'mm', format:'a4'});
  const W=210, M=18, CW=W-2*M, BLUE=[25,87,184], GREEN=[15,127,84], INK=[15,35,61], GRAY=[75,95,120];
  let y=M; const gen=nowBR();
  const ensure=h=>{ if(y+h>297-18){ doc.addPage(); y=M; } };
  const para=(t,{size=10,color=INK,style='normal',gap=1.5,indent=0}={})=>{ doc.setFont('helvetica',style); doc.setFontSize(size); doc.setTextColor(...color); const lines=doc.splitTextToSize(pdfSafe(t),CW-indent); const lh=size*0.42; for(const ln of lines){ ensure(lh); doc.text(ln,M+indent,y+lh*0.8); y+=lh; } y+=gap; };
  const head=(t,lvl=2)=>{ ensure(14); y+= lvl===1?2:3; para(t,{size:lvl===1?16:12,color:lvl===1?BLUE:INK,style:'bold',gap:lvl===1?2:1.5}); };
  const table=(head,body,widths)=>{ autoTable(doc, {startY:y, head:[head], body:body.map(r=>r.map(pdfSafe)), margin:{left:M,right:M}, styles:{font:'helvetica',fontSize:9,cellPadding:2,textColor:INK,lineColor:[212,223,235],lineWidth:.2,overflow:'linebreak'}, headStyles:{fillColor:[234,241,248],textColor:GRAY,fontStyle:'bold'}, columnStyles:widths, theme:'grid'}); y=doc.lastAutoTable.finalY+4; };
  // capa
  doc.setFillColor(...BLUE); doc.rect(0,0,W,6,'F'); doc.setFillColor(...GREEN); doc.rect(0,6,W,1.5,'F');
  y=22; para(`CertificaR Acadêmico v${APP_VERSION} · desenvolvido por Vamberto Oliveira de Souza`,{size:10,color:GREEN,style:'bold',gap:1}); para(model.length>1?'Guia consolidado de cadastro no Currículo Lattes':'Guia de cadastro no Currículo Lattes',{size:20,style:'bold',gap:2});
  para(`Gerado em ${gen}. ${model.length} certificado(s).`,{size:10,color:GRAY,gap:3}); para(AVISO,{size:9,color:GRAY,gap:1.5}); para(AVISO_INDEPENDENTE,{size:9,color:GRAY,gap:4});
  if (model.some(m=>m.demo)) para('Atenção: este guia contém exemplos fictícios da demonstração do app.',{size:9.5,color:[143,84,0],style:'bold',gap:4});
  const idxY=y; const starts=[];
  if (model.length>1){ head('Índice',2); y+=model.length*6+4; }
  model.forEach((m,i)=>{
    if (model.length>1 || i>0){ doc.addPage(); y=M; }
    starts.push(doc.getNumberOfPages());
    head(`${model.length>1?(i+1)+'. ':''}${m.titulo}`,1);
    if (m.demo) para('Exemplo fictício da demonstração. Não use estes dados.',{size:9,color:[143,84,0],style:'bold'});
    head('1. Identificação do certificado'); table(['Item','Valor'], m.ident, {0:{cellWidth:45,fontStyle:'bold'}});
    head('2. Seção recomendada no Lattes'); para(m.secao,{style:'bold'}); if(m.justificativa) para('Justificativa: '+m.justificativa); para(`Confiança na extração: ${m.confExtr}. Confiança no enquadramento: ${m.confEnq}.`,{size:9,color:GRAY});
    head('3. Caminho de navegação'); para(m.caminho,{style:'bold'}); para(`${m.verif}. ${m.notaVerif}`,{size:9,color:GRAY});
    head('4. Passo a passo'); m.passos.forEach((p,j)=>para(`${j+1}. ${p}`,{indent:2,gap:1}));
    y+=2; head('5. Campos e valores'); table(['Campo do Lattes','Valor sugerido','Situação'], m.rows, {0:{cellWidth:45,fontStyle:'bold'},2:{cellWidth:38}});
    if (m.complementar){ head('6. Texto sugerido para informações complementares'); para(m.complementar); } else { head('6. Texto sugerido para informações complementares'); para('Não se aplica.',{color:GRAY}); }
    head('7. Pendências e alertas'); if(m.pend.length) m.pend.forEach(p=>para('- '+p,{indent:2,gap:1})); else para('Nenhuma pendência.',{color:GRAY});
    y+=2; head('8. Fontes usadas para orientar o enquadramento'); m.fontes.forEach(f=>para('- '+f,{indent:2,size:9,gap:1}));
    y+=2; head('9. Rastreabilidade'); para(`Gerado em ${gen}. Base de regras ${m.versaoRegras}. Leitura: ${m.modelo}.`);
  });
  if (model.length>1){
    doc.setPage(1); let yy=idxY+12;
    model.forEach((m,i)=>{ doc.setFont('helvetica','normal'); doc.setFontSize(10); doc.setTextColor(...BLUE); const t=pdfSafe(`${i+1}. ${m.titulo}`).slice(0,90); doc.textWithLink(t, M, yy, {pageNumber:starts[i]}); doc.setTextColor(...GRAY); doc.text(`p. ${starts[i]}`, W-M, yy, {align:'right'}); yy+=6; });
  }
  const n=doc.getNumberOfPages();
  for (let p=1;p<=n;p++){ doc.setPage(p); doc.setFont('helvetica','normal'); doc.setFontSize(8); doc.setTextColor(...GRAY); doc.text(pdfSafe(`CertificaR Acadêmico v${APP_VERSION}, desenvolvido por Vamberto Oliveira de Souza · gerado em ${gen}`), M, 290); doc.text(`Página ${p} de ${n}`, W-M, 290, {align:'right'}); }
  return doc.output('blob');
}
