/** Guia em DOCX, montado direto em XML (portado da 1.0.0). */
// @ts-nocheck -- código portado da 1.0, coberto pelos testes do modelo do guia
import JSZip from 'jszip';
import { AVISO, AVISO_INDEPENDENTE, type GuideEntry } from '@cl/shared';
import { APP_VERSION, nowBR } from '../state';

const xe = (s: unknown) => String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
export async function buildDOCX(model: GuideEntry[]): Promise<Blob> {
  const gen=nowBR();
  const run=(t,{b=false,color='',size=0}={})=>`<w:r><w:rPr>${b?'<w:b/>':''}${color?`<w:color w:val="${color}"/>`:''}${size?`<w:sz w:val="${size}"/>`:''}</w:rPr><w:t xml:space="preserve">${xe(t)}</w:t></w:r>`;
  const p=(t,o={})=>`<w:p>${o.style?`<w:pPr><w:pStyle w:val="${o.style}"/></w:pPr>`:''}${run(t,o)}</w:p>`;
  const pb='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  const cell=(t,{b=false,fill='',w=0}={})=>`<w:tc><w:tcPr>${w?`<w:tcW w:w="${w}" w:type="dxa"/>`:''}${fill?`<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`:''}</w:tcPr>${p(t,{b})}</w:tc>`;
  const table=(head,rows,widths)=>`<w:tbl><w:tblPr><w:tblStyle w:val="Grade"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid>${widths.map(w=>`<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${head.map((h,i)=>cell(h,{b:true,fill:'EAF1F8',w:widths[i]})).join('')}</w:tr>${rows.map(r=>`<w:tr>${r.map((c,i)=>cell(c,{b:i===0,w:widths[i]})).join('')}</w:tr>`).join('')}</w:tbl>${p('')}`;
  let body=p(`CertificaR Acadêmico v${APP_VERSION} · desenvolvido por Vamberto Oliveira de Souza`,{b:true,color:'0F7F54'})+p(model.length>1?'Guia consolidado de cadastro no Currículo Lattes':'Guia de cadastro no Currículo Lattes',{style:'Title'})+p(`Gerado em ${gen}. ${model.length} certificado(s).`,{color:'4B5F78'})+p(AVISO,{color:'4B5F78'})+p(AVISO_INDEPENDENTE,{color:'4B5F78'});
  if (model.some(m=>m.demo)) body+=p('Atenção: este guia contém exemplos fictícios da demonstração do app.',{b:true,color:'8F5400'});
  if (model.length>1){ body+=p('Índice',{style:'Heading1'}); model.forEach((m,i)=>body+=p(`${i+1}. ${m.titulo}`)); }
  model.forEach((m,i)=>{
    if (model.length>1) body+=pb;
    body+=p(`${model.length>1?(i+1)+'. ':''}${m.titulo}`,{style:'Heading1'});
    if (m.demo) body+=p('Exemplo fictício da demonstração. Não use estes dados.',{b:true,color:'8F5400'});
    body+=p('1. Identificação do certificado',{style:'Heading2'})+table(['Item','Valor'],m.ident,[2600,6400]);
    body+=p('2. Seção recomendada no Lattes',{style:'Heading2'})+p(m.secao,{b:true})+(m.justificativa?p('Justificativa: '+m.justificativa):'')+p(`Confiança na extração: ${m.confExtr}. Confiança no enquadramento: ${m.confEnq}.`,{color:'4B5F78'});
    body+=p('3. Caminho de navegação',{style:'Heading2'})+p(m.caminho,{b:true})+p(`${m.verif}. ${m.notaVerif}`,{color:'4B5F78'});
    body+=p('4. Passo a passo',{style:'Heading2'})+m.passos.map((s,j)=>p(`${j+1}. ${s}`)).join('');
    body+=p('5. Campos e valores',{style:'Heading2'})+table(['Campo do Lattes','Valor sugerido','Situação'],m.rows,[2600,4400,2000]);
    body+=p('6. Texto sugerido para informações complementares',{style:'Heading2'})+p(m.complementar||'Não se aplica.');
    body+=p('7. Pendências e alertas',{style:'Heading2'})+(m.pend.length?m.pend.map(x=>p('• '+x)).join(''):p('Nenhuma pendência.'));
    body+=p('8. Fontes usadas para orientar o enquadramento',{style:'Heading2'})+m.fontes.map(f=>p('• '+f)).join('');
    body+=p('9. Rastreabilidade',{style:'Heading2'})+p(`Gerado em ${gen}. Base de regras ${m.versaoRegras}. Leitura: ${m.modelo}.`);
  });
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const docXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="160"/></w:pPr><w:rPr><w:b/><w:color w:val="0F233D"/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1957B8"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="0F233D"/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="Grade"><w:name w:val="Grade"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D4DFEB"/><w:left w:val="single" w:sz="4" w:color="D4DFEB"/><w:bottom w:val="single" w:sz="4" w:color="D4DFEB"/><w:right w:val="single" w:sz="4" w:color="D4DFEB"/><w:insideH w:val="single" w:sz="4" w:color="D4DFEB"/><w:insideV w:val="single" w:sz="4" w:color="D4DFEB"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('word/document.xml',docXml); zip.file('word/styles.xml',styles);
  return zip.generateAsync({type:'blob', mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
