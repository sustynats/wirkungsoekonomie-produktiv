import path from 'node:path';
import {RSS_CHANNELS,SDG_RSS_CHANNEL} from './rss-channels.mjs';
import fs from 'node:fs';
import { themenVon } from './themen.mjs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {escape as esc} from './editorial-markdown.mjs';
import {mixedFeedItems,feedDate,episodeFeedDate,isEpisodeReview} from './feed-order.mjs';
import {compareTickerRecords,analysisOrderLabel} from '../../assets/js/ticker-order.js';
import {searchWords,searchBucket,wordVariants,indexPrefixes} from '../../assets/js/ticker-search.js';
import {renderRecentSdgMeasures,sdgEditionTitle} from './sdg/edition-pages.mjs';
import {SDG_TRACKER_TITLE,SDG_TRACKER_DESCRIPTION,SDG_TRACKER_EVIDENCE,SDG_TRACKER_INTRO} from './sdg/presentation.mjs';
export {searchWords,searchBucket};

export const APP_TYPES = {news:'News',analysis:'Meinung & Analyse',book:'Bücher',listened:'Nachgehört',watched:'Nachgesehen',read:'Nachgelesen'};
export const APP_TOPICS = {alle:'Alle',politik:'Politik',wirtschaft:'Wirtschaft',gesellschaft:'Gesellschaft',technik:'Technik',klima:'Umwelt & Klima',gesundheit:'Gesundheit',wissenschaft:'Wissenschaft',international:'International'};
export const PAGE_SIZE=20;

// Die Daten der App liegen gepackt auf der Seite. Sie sind reiner Text und
// schrumpfen dabei auf ein Sechstel; GitHub Pages liefert hoechstens 1 GB aus,
// und der Ticker war der groesste Zuwachs. Der Browser entpackt selbst
// (DecompressionStream), wie die Suche es schon tut. Der Zeitstempel bleibt
// leer, damit zwei gleiche Staende auch gleiche Dateien ergeben.
export const DATEN_ENDUNG='.json.gz';
export function schreibeDaten(datei,wert){
 const inhalt=gzipSync(Buffer.from(JSON.stringify(wert)),{level:9,mtime:0});
 fs.mkdirSync(path.dirname(datei),{recursive:true});
 const vorlaeufig=`${datei}.tmp-${process.pid}`;
 try{fs.writeFileSync(vorlaeufig,inhalt);fs.renameSync(vorlaeufig,datei);}
 finally{fs.rmSync(vorlaeufig,{force:true});}
}
const base='/wirkungsticker/';
const sdgSearchHref='/suche.html?bereich=SDG-Tracker';
const appSearchHref = sdgActive => sdgActive ? sdgSearchHref : base + 'suche/';
export function hasTickerAppNavigation(html, {sdgActive = false} = {}) {
 return html.includes(`class="ticker-app-search" href="${appSearchHref(sdgActive)}"`)
   && html.includes('class="ticker-app-nav"');
}
export function contentType(item){return item.type==='story'?'news':item.value.format==='book_and_impact'||item.value.subtype==='book_review'?'book':['listened','watched','read'].includes(item.value.subtype)?item.value.subtype:'analysis';}
// Ressorts kommen aus dem gemeinsamen Verzeichnis: Etiketten UND Titel/Anriss
// (scripts/news/themen.mjs). Personal formats do not all have editorial topic
// tags, und ein Etikett aus einem anderen Ressort darf den Titel nicht mehr
// verdecken.
export const contentTopics = themenVon;
export function appNavigation(canonical,{sdgActive=false}={}){
 const route=new URL(canonical).pathname;
 const active=route===base?'start':route.startsWith(base+'analyse/')||route===base+'analysen/'?'analysen':route===base+'merkzettel/'?'merkzettel':route===base+'news/'||!/^\/(?:wirkungsticker)\/(?:mehr|suche|quellen|methodik)\//.test(route)?'news':'mehr';
 const links=[['start','Start','⌂',''],['news',sdgActive?'SDG-Ausgaben':'News','▤',sdgActive?'sdg/':'news/'],['analysen','Analysen','◈','analysen/'],['merkzettel','Merkzettel','☆','merkzettel/'],['mehr','Mehr','⋯','mehr/']];
 const current=sdgActive&&active==='news'&&!route.startsWith(base+'sdg/')?null:active;
 const searchHref=appSearchHref(sdgActive);
 const searchLabel=sdgActive?'SDG-Maßnahmen und Ausgaben durchsuchen':'Im Wirkungsticker suchen';
 return `<div class="ticker-app-header"><a href="${base}" class="ticker-app-brand">Wirkungsticker</a><a class="ticker-app-search" href="${searchHref}" aria-label="${searchLabel}"><span aria-hidden="true">⌕</span> Suche</a></div><nav class="ticker-app-nav" aria-label="Wirkungsticker">${links.map(([key,label,icon,url])=>`<a href="${base+url}"${current===key?' aria-current="page"':''}><span aria-hidden="true">${icon}</span><span>${label}</span></a>`).join('')}</nav>`;
}
function absoluteCard(html){return html.replace(/\b(href|src|data-news-href)="(\.\.?\/[^"<>]*)"/g,(_,attr,url)=>`${attr}="${esc(new URL(url,'https://wirkungsoekonomie.de/wirkungsticker/').pathname)}"`);}
export function appRecords(stories,analyses,storiesById,{storyCard,editorialCard}){
 return mixedFeedItems(stories,analyses).map((item,i)=>{const v=item.value,type=contentType(item),url=base+(type==='news'?'':'analyse/')+v.slug+'/';
 return {id:createHash('sha256').update(`${item.type}:${v.analysis_id||v.story_id||v.slug}`).digest('hex').slice(0,20),type,label:APP_TYPES[type],title:v.title,url,date:feedDate(v,item.type==='story'?'story':'analysis'),...(isEpisodeReview(v)?{episode_date:episodeFeedDate(v)}:{}),topics:contentTopics(v),summary:v.teaser||v.analysis?.summary||v.subtitle||'',search:[APP_TYPES[type],recordSearchText(v)].join(' '),html:absoluteCard(item.type==='story'?storyCard(v,i):editorialCard(v,storiesById.get(v.story_id),i))};});
}
export function recordSearchText(v) {
 const source=v.source_media||{}, analysis=v.analysis||{};
 // Only fields that appear in the public article or its source references; never editorial notes.
 return [v.title,v.subtitle,v.teaser,v.body_markdown?.replace(/<!--[\s\S]*?-->/g,''),v.book?.title,v.book?.author,v.source_document?.title,
  ...(v.sections||[]).flatMap(s=>[s.title,s.heading,...(s.paragraphs||[])]),
  ...['summary','detail_summary','why_relevant','impact_potential','impact_risks','mechanisms','first_order','second_order','third_order','side_effects','uncertainties','watch_next'].flatMap(k=>Array.isArray(analysis[k])?analysis[k].filter(x=>typeof x==='string'):[typeof analysis[k]==='string'?analysis[k]:'']),
  ...(Array.isArray(v.topic)?v.topic:[]),...(Array.isArray(v.tags)?v.tags:[]),source.show,source.episode_title,...(source.hosts||[]),...(source.guests||[]),
  ...(v.sources||[]).flatMap(s=>{let host='';try{host=new URL(s.url).hostname;}catch{}return [s.publisher,s.title,host];})].filter(x=>typeof x==='string').join(' ');
}
function viewSwitch(){return '<div class="news-view-toggle" role="group" aria-label="Feedansicht"><button type="button" data-app-view="compact" aria-pressed="true">Kompakt</button><button type="button" data-app-view="detailed" aria-pressed="false">Ausführlich</button></div>';}
// Ein Ressort, zu dem es keinen einzigen Beitrag gibt, wird nicht angeboten.
// Gemessen am 17.09.2026: "Wissenschaft" traf 0 von 363 veroeffentlichten
// Meldungen - die Quellenliste hat keine Wissenschaftsquelle. Ein Filter, der
// immer leer antwortet, ist ein Fehler und keine Auswahl. (Die Luecke selbst
// bleibt eine redaktionelle Frage: sie schliesst sich mit Quellen, nicht mit
// einem weicheren Muster - "Studie" im Titel macht eine Pisa-Debatte nicht zur
// Wissenschaftsmeldung.)
function ressorts(vorhanden){
 return Object.entries(APP_TOPICS).filter(([key])=>key==='alle'||!vorhanden||vorhanden.has(key));
}
function filters(mode,vorhanden=null){
 const types=[['alle','Alle Formate'],...Object.entries(APP_TYPES).filter(([key])=>mode!=='analysen'||key!=='news')];
 const entries=mode==='news'?ressorts(vorhanden):types.map(([key,label])=>[key,key==='alle'?'Alle':label]);
 const options=list=>list.map(([key,label])=>`<option value="${key}">${esc(label)}</option>`).join('');
 return `<div class="ticker-app-filter-row"><details class="ticker-app-filter-menu"><summary>Filter<span data-app-filter-count></span></summary><form class="ticker-app-filter-panel" data-app-filter-form><strong>Beiträge filtern</strong>${mode!=='news'?`<label>Format<select name="typ">${options(types)}</select></label>`:''}<label>Ressort<select name="ressort">${options(ressorts(vorhanden).map(([k,v])=>[k,k==='alle'?'Alle Ressorts':v]))}</select></label>${mode==='suche'?'<label>Sortieren<select name="sort"><option value="relevanz">Passendste zuerst</option><option value="neueste">Neueste zuerst</option></select></label>':''}${viewSwitch()}<div class="ticker-filter-actions"><button class="btn btn-primary" type="submit">Anwenden</button><button class="btn btn-secondary" type="button" data-app-clear-filters>Zurücksetzen</button></div></form></details><div class="ticker-app-filters" role="group" aria-label="${mode==='news'?'Ressort':'Beitragsart'}">${entries.map(([key,label])=>`<a href="?${mode==='news'?'ressort':'typ'}=${key}" data-app-filter="${key}"${key==='alle'?' aria-current="true"':''}>${esc(label)}</a>`).join('')}</div></div>`;
}
export function buildAppPages({root,stories,analyses,storiesById,storyCard,editorialCard,pageShell,write,updatedAt,appTools="",lagen=[],sdgTicker=null}){
 const records=appRecords(stories,analyses,storiesById,{storyCard,editorialCard});
 const vorhandeneRessorts=new Set(records.flatMap((record)=>record.topics||[]));
 const revision=createHash('sha256').update(JSON.stringify(records)).digest('hex').slice(0,16);
 const api=path.join(root,'wirkungsticker/data/app');
 // Only this generator owns this directory; remove obsolete public partitions.
 fs.rmSync(api,{recursive:true,force:true});
 const buckets=Array.from({length:128},()=>({}));
 for(const r of records){
  const {search,...publicRecord}=r;schreibeDaten(path.join(api,'items',r.id+DATEN_ENDUNG),publicRecord);
  for(const w of new Set(searchWords(search).flatMap(wordVariants))){for(const p of indexPrefixes(w)){const bucket=buckets[Number(searchBucket(p))];bucket[p]??=[];if(!bucket[p].includes(r.id))bucket[p].push(r.id);}}
 }
 buckets.forEach((bucket,i)=>schreibeDaten(path.join(api,'search',i+DATEN_ENDUNG),bucket));
 const feeds={};
 for(const mode of ['news','analysen'])for(const key of mode==='news'?Object.keys(APP_TOPICS):['alle',...Object.keys(APP_TYPES).filter(k=>k!=='news')]){
  const selected=records.filter(r=>(mode==='news'?r.type==='news':r.type!=='news')&&(key==='alle'||(mode==='news'?r.topics.includes(key):r.type===key))).sort((a,b)=>compareTickerRecords(a,b,mode==='analysen'?key:'alle'));
  const prefix=mode+'-'+key;feeds[prefix]={count:selected.length,pages:Math.ceil(selected.length/PAGE_SIZE)};
  for(let i=0;i<selected.length;i+=PAGE_SIZE)schreibeDaten(path.join(api,'feeds',prefix+'-'+i/PAGE_SIZE+DATEN_ENDUNG),{revision,items:selected.slice(i,i+PAGE_SIZE).map(({search,...r})=>r)});
 }
 schreibeDaten(path.join(api,'manifest'+DATEN_ENDUNG),{revision,page_size:PAGE_SIZE,feeds,lookup:Object.fromEntries(records.map(r=>[r.url,{id:r.id,url:r.url,type:r.type,date:r.date,...(r.episode_date?{episode_date:r.episode_date}:{}),title:r.title,topics:r.topics}]))});
 const routes=[];
 function page(slug,title,description,body,{noindex=false,mode=''}={}){const route=base+slug;write(path.join(root,route,'index.html'),pageShell({title,description,sdgActive:Boolean(sdgTicker),canonical:'https://wirkungsoekonomie.de'+route,base:slug?'../../':'../',body:`<main id="main-content" data-no-glossary data-search-content data-news-reader="list" class="ticker-app-main"${mode?` data-ticker-app="${mode}" data-app-revision="${revision}"`:''}>${body}</main>`,publicUpdatedAt:updatedAt,robots:noindex?'noindex,follow':'',extraScript:'<script type="module" src="/assets/js/news-app.js?v=20260928-order"></script>',jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:title,url:'https://wirkungsoekonomie.de'+route}}));if(!noindex)routes.push(route.slice(1));}
 const newsRssLabel=sdgTicker?'Nachrichtenarchiv (RSS)':RSS_CHANNELS.news.label;
 const archiveSearchLabel='Nachrichtenarchiv und Redaktion durchsuchen';
 const searchLinks=sdgTicker
   ? [['SDG-Maßnahmen und Ausgaben durchsuchen',sdgSearchHref],[archiveSearchLabel,base+'suche/']]
   : [['Alle Inhalte durchsuchen',base+'suche/']];
 const cardList=(list)=>list.map(r=>r.html).join('\n');
 // Die Lagen des jUengsten Tages als klare Einstiege: Kopfzeile, Satz, Zahl.
 // Die Karten selbst bleiben auf der Lage-Seite - die Startseite soll ordnen,
 // nicht alles zeigen (Natalie am 17.09.: „Die Startseite koennte sehr klar
 // werden: Morgenlage, Mittagslage, Abendlage").
 const lagenAbschnitt=()=>{
  const gueltig=(lagen||[]).filter(l=>l&&l.lage_id&&l.date&&Number.isFinite(Date.parse(l.stand)));
  if(!gueltig.length) return '';
  const tag=gueltig.map(l=>l.date).sort().at(-1);
  const heute=gueltig.filter(l=>l.date===tag).sort((a,b)=>Date.parse(b.stand)-Date.parse(a.stand));
  const datum=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',day:'numeric',month:'long'}).format(new Date(heute[0].stand));
  const stand=(l)=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(l.stand));
  return `<section class="section ticker-home-lagen" aria-labelledby="lagen-titel"><div class="ticker-section-heading"><h2 id="lagen-titel">Die Lage am ${esc(datum)}</h2></div><ol class="ticker-lagen-liste">${heute.map(l=>`<li><a href="${base}lage/${esc(l.lage_id)}/"><p class="ticker-lage-kicker">${esc(l.label)} · Stand ${esc(stand(l))} Uhr</p><p class="ticker-lage-satz">${esc(l.headline)}</p><p class="ticker-lage-zahl">${l.counts&&l.counts.total?`${l.counts.total} ${l.counts.total===1?'Entwicklung':'Entwicklungen'}${l.counts.fortgeschrieben?` · ${l.counts.fortgeschrieben} fortgeschrieben`:''}`:l.processing_status?'Verarbeitung verzögert':'noch keine neue Nachricht veröffentlicht'}</p>${l.processing_status?.note?`<p role="status">${esc(l.processing_status.note)}</p>`:''}</a></li>`).join('')}</ol></section>`;
 };
 const newestNews=records.filter(r=>r.type==='news').slice(0,4), opinion=records.filter(r=>r.type==='analysis').slice(0,3),books=records.filter(r=>r.type==='book').slice(0,2),media=records.filter(r=>['listened','watched'].includes(r.type)).sort((a,b)=>compareTickerRecords(a,b,'media')).slice(0,3);
 const readings=records.filter(r=>r.type==='read').slice(0,3);
 const section=(title,list,link)=>`<section class="section ticker-home-section"><div class="ticker-section-heading"><h2>${title}</h2><a href="${base+link}">Alle ansehen →</a></div><div class="news-grid">${cardList(list)}</div></section>`;
 const editorialSections=`${section('Meinung & Analyse',opinion,'analysen/')} ${section('Buch & Wirkung',books,'analysen/?typ=book')}${section('Nachgehört & Nachgesehen',media,'analysen/?typ=listened')}${readings.length?section('Nachgelesen',readings,'analysen/?typ=read'):''}<section class="section"><h2>Dein Wirkungsticker</h2><p>Beiträge auf dem <a href="${base}merkzettel/">Merkzettel</a> sammeln oder den Wirkungsticker über das Browsermenü zum Home-Bildschirm hinzufügen.</p><a href="${base}mehr/">Mehr entdecken →</a></section>`;
 if(sdgTicker){
  const recent=sdgTicker.releases.map(item=>item.manifest)
    .sort((left,right)=>right.scheduled_at.localeCompare(left.scheduled_at)).slice(0,3);
  const editions=recent.map(edition=>`<li><a href="${base}sdg/ausgabe/${esc(edition.edition_id)}/">${esc(sdgEditionTitle(edition))}</a> · ${edition.items.length} geprüft</li>`).join('');
  page('',`${SDG_TRACKER_TITLE} - Wirkungsticker`,SDG_TRACKER_DESCRIPTION,`
<header class="ticker-app-title"><p class="hero-kicker">Wirkungsticker</p><h1>${esc(SDG_TRACKER_TITLE)}</h1><p>${esc(SDG_TRACKER_INTRO)}</p><a class="btn btn-primary" href="${base}sdg/">SDG-Ausgaben ansehen</a></header>
${renderRecentSdgMeasures(sdgTicker,esc)}
<section class="section ticker-home-lagen"><h2>Jüngste Ausgaben</h2><ol class="ticker-lagen-liste">${editions}</ol><a href="${base}sdg/">Alle SDG-Ausgaben</a> · <a href="${SDG_RSS_CHANNEL.path}">${esc(SDG_RSS_CHANNEL.label)}</a> · <a href="${base}news/">Nachrichtenarchiv</a></section>
<section class="section ticker-home-explainer" id="methodik"><h2>Wie wir Veränderungen und Folgen einordnen</h2><p>${esc(SDG_TRACKER_EVIDENCE)}</p><p>Als Bezug dienen die 17 UN-Nachhaltigkeitsziele und die <a href="/verstehen/sdgs-sdgplus/">wirkungsökonomische Ergänzung SDG+</a>. Bei deutschen Fällen kommt die Deutsche Nachhaltigkeitsstrategie hinzu.</p><a href="${base}methodik/">Methodik des Wirkungstickers</a></section>
<section class="section" aria-labelledby="ticker-redaktion-title"><h2 id="ticker-redaktion-title">Redaktion</h2><p>Die Beiträge der Redaktion erscheinen unabhängig von den SDG-Ausgaben.</p><nav aria-labelledby="ticker-redaktion-title"><a href="${base}analysen/?typ=analysis">Meinung &amp; Analyse</a> · <a href="${base}analysen/?typ=listened">Nachgehört</a> · <a href="${base}analysen/?typ=watched">Nachgesehen</a> · <a href="${base}analysen/?typ=read">Nachgelesen</a> · <a href="${base}analysen/?typ=book">Buch &amp; Wirkung</a></nav></section>
${editorialSections}`);
 }else{
 page('','Wirkungsticker – Start','Nachrichten. Einordnen. Wirkung verstehen.',`<header class="ticker-app-title"><p class="hero-kicker">Wirkungsticker</p><h1>Nachrichten. Einordnen.<br>Wirkung verstehen.</h1><p>Was verändert sich – und was könnte daraus für Mensch, Planet und Demokratie folgen?</p><a class="btn btn-primary" href="${base}news/">Aktuelle News</a></header>${lagenAbschnitt()}${section('Aktuelle Meldungen',newestNews,'news/')}<section class="section ticker-home-explainer" id="methodik"><h2>Was macht den Wirkungsticker anders?</h2><p>Vom berichteten Ereignis zu seinen möglichen Folgen: Faktencheck, Folgencheck und begründete Wirkungspfade helfen bei der Einordnung.</p><div class="ticker-explainer-grid"><div><strong>Mensch</strong><p>Lebensbedingungen, Rechte, Gesundheit und Teilhabe.</p></div><div><strong>Planet</strong><p>Klima, Ressourcen und natürliche Lebensgrundlagen.</p></div><div><strong>Demokratie</strong><p>Kontrolle, Mitsprache und institutionelle Handlungsfähigkeit.</p></div></div><p>Ring = Status · Balken = Tragweite · +/− = Richtung</p><a href="${base}methodik/">So entsteht die Bewertung →</a></section>${editorialSections}`);
 }
 for(const mode of ['news','analysen','merkzettel','suche']){
  const title={news:sdgTicker?'Nachrichtenarchiv':'News',analysen:'Analysen',merkzettel:'Merkzettel',suche:sdgTicker?'Suche in Nachrichtenarchiv und Redaktion':'Suche'}[mode];
  const initial=mode==='news'?records.filter(r=>r.type==='news').slice(0,PAGE_SIZE):mode==='analysen'?records.filter(r=>r.type!=='news').slice(0,PAGE_SIZE):[];
  page(mode+'/',title+' – Wirkungsticker',mode==='news'?(sdgTicker?'Bisherige Meldungen des Wirkungstickers.':'Aktuelle Nachrichten aus Politik, Wirtschaft, Gesellschaft und Technik.'):mode==='analysen'?'Meinung & Analyse, Bücher, Nachgehört, Nachgesehen und Nachgelesen von Natalie Weber.':title+' im Wirkungsticker.',`<header class="ticker-app-title"><h1>${title}</h1>${mode==='news'||mode==='analysen'?`<p><a class="text-link" href="${RSS_CHANNELS[mode==='news'?'news':'analyses'].path}">${mode==='news'?newsRssLabel:RSS_CHANNELS.analyses.label}</a></p>`:''}${mode==='merkzettel'?'<p>Deine gespeicherten Beiträge – auf diesem Gerät auch ohne Anmeldung.</p>':''}${mode==='suche'&&sdgTicker?`<p><a href="${sdgSearchHref}">SDG-Maßnahmen und Ausgaben durchsuchen</a></p>`:''}</header><div class="ticker-app-toolbar">${mode==='suche'?`<form class="ticker-app-search-form" role="search"><label for="ticker-query">${sdgTicker?archiveSearchLabel:'Wirkungsticker durchsuchen'}</label><div><input id="ticker-query" name="q" type="search" placeholder="Thema, Titel oder Sendung" autocomplete="off" maxlength="160"><button type="submit" class="btn btn-primary" aria-label="Suchen"><span aria-hidden="true">⌕</span></button></div></form>`:''}${filters(mode,vorhandeneRessorts)}</div><section class="section ticker-app-feed">${mode==='analysen'?`<p class="ticker-app-order" data-app-order>${esc(analysisOrderLabel())}</p>`:''}<p data-app-status role="status" aria-live="polite"></p><div class="news-grid news-grid--compact" data-app-grid>${cardList(initial)}</div><div data-app-sentinel aria-hidden="true"></div><button class="btn btn-secondary ticker-load-more" data-app-more type="button">Weitere Beiträge laden</button><noscript><p>Zum fortlaufenden Nachladen und Filtern bitte JavaScript aktivieren. Beiträge sind auch über die RSS-Feeds für <a href="${RSS_CHANNELS.news.path}">${sdgTicker?'das Nachrichtenarchiv':'News'}</a> und <a href="${RSS_CHANNELS.analyses.path}">Analysen und Nachbesprechungen</a> erreichbar.</p></noscript></section>`,{noindex:['suche','merkzettel'].includes(mode),mode});
 }
 page('mehr/','Mehr – Wirkungsticker','Formate, Methodik und Hintergründe des Wirkungstickers.',`<header class="ticker-app-title"><h1>Mehr entdecken</h1></header><section class="section ticker-more-links">${[['Buch & Wirkung',base+'analysen/?typ=book'],['Nachgehört',base+'analysen/?typ=listened'],['Nachgesehen',base+'analysen/?typ=watched'],['Nachgelesen',base+'analysen/?typ=read'],['Methodik',base+'methodik/'],['Quellen & Auswahl',base+'quellen/'],['Über den Wirkungsticker','/institut/projekte/wirkungsticker/'],['Wirkungsökonomie erklärt','/so-wirkt-wirkungsoekonomie/'],['Über die Wirkungsökonomie','/ueber-die-woek/'],...searchLinks,[newsRssLabel,RSS_CHANNELS.news.path],[RSS_CHANNELS.analyses.label,RSS_CHANNELS.analyses.path]].map(([name,url])=>`<a href="${url}">${name}<span aria-hidden="true">→</span></a>`).join('')}</section><div class="section"><button class="btn btn-secondary" type="button" data-news-refresh-button>Aktualisieren</button><span data-news-refresh-status role="status"></span></div>${absoluteCard(appTools)}`);
 return routes;
}
