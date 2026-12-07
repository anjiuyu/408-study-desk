const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const releaseAssets=window.StudyDeskRelease;
const contentLoading=window.StudyDeskLoading;
const STORE="kaoyan-408-portfolio-v1", VIEW_STORE="kaoyan-408-portfolio-view", LEVELS=["陌生","模糊","会用","熟练"], INTERVALS=[1,3,7,14];
const KNOWLEDGE_SCOPE_LABELS=Object.freeze({syllabus:"考纲知识点",supplementary:"辅助知识点"});
const SOURCE_TAG_LABELS=Object.freeze({汤小丹:"出处：汤小丹"});
const PAGE_SIZES=Object.freeze({library:60,glossary:100,pitfalls:80});
const firstPages=releaseAssets?{library:SEED_ENTRIES.length,glossary:GLOSSARY_TERMS.length}:PAGE_SIZES;
let state=load(), filtered=[], quizQueue=[], quizIndex=0, quizReturnFocus=null, quizRated=0, quizSkipped=0, quizRevealed=false, quizBusy=false, activeView="library", entryCache=null;
const visibleLimits={...PAGE_SIZES,...firstPages};
const initializedViews=new Set(),viewInitPromises=new Map(),resourcePromises=new Map(),resourceScriptPromises=new Map(),viewScrollPositions=new Map();
const ENTRY_SEARCH_CACHE=new WeakMap(), PITFALL_SEARCH_CACHE=new WeakMap(), TERM_SEARCH_CACHE=new WeakMap();
let TERM_INDEX,TERM_FORMS_BY_START,TERM_ELLIPSIS_BY_SUFFIX,TERM_STRUCTURAL_RELATIONS;
const TERM_ELLIPSIS_SUFFIXES=["时间复杂度","设备接口","调度算法","置换算法","分配算法","寄存器","信号量","控制块","描述符","处理程序","管理程序","存储器","存储区","数据结构","原语","队列","指针","目录","访问","管理","操作","分配","对象","指令","算法","机制","策略","方式","模型","接口","异常"];
let termHistory=[],currentModalTerm=null,termRequest=0,knowledgeRequest=0,editorRequest=0;
const RELATION_WEIGHT={used:1,peer:2,parent:3,pending:0};
const RELATION_ITEMS_CACHE=new Map(),VISIBLE_RELATIONS_CACHE=new Map();
function* buildTermIndex(terms,{peerGroups,taxonomy}){
  const index=new Map(),byStart=new Map(),prefixes=new Map(),bySuffix=new Map(),relations=new Map();
  function append(map,key,value){
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(value);
  }
  let processed=0;
  for(const term of terms){
    for(const form of [term.name,...(term.aliases||[]),...(term.linkAliases||[])])index.set(form,term);
    if(++processed%250===0)yield;
  }
  for(const [form,term] of index){
    if(!form)continue;
    append(byStart,form[0],form);
    const suffix=TERM_ELLIPSIS_SUFFIXES.find(item=>form.endsWith(item));
    if(suffix){
      const prefix=form.slice(0,-suffix.length),key=`${suffix}\u0000${prefix}`;
      if(prefix.length>=2&&!prefixes.has(key))prefixes.set(key,{term,form,prefix,suffix});
    }
    if(++processed%250===0)yield;
  }
  for(const forms of byStart.values())forms.sort((a,b)=>b.length-a.length);
  for(const item of prefixes.values())append(bySuffix,item.suffix,item);
  for(const group of peerGroups)for(const name of group)for(const peer of group)if(peer!==name)append(relations,name,{name:peer,type:"peer"});
  for(const branch of taxonomy)for(const child of (branch.children||[])){
    append(relations,child,{name:branch.parent,type:"parent"});
    if(branch.peers!==false)for(const sibling of branch.children)if(sibling!==child)append(relations,child,{name:sibling,type:"peer"});
  }
  TERM_INDEX=index;TERM_FORMS_BY_START=byStart;TERM_ELLIPSIS_BY_SUFFIX=bySuffix;TERM_STRUCTURAL_RELATIONS=relations;
  RELATION_ITEMS_CACHE.clear();VISIBLE_RELATIONS_CACHE.clear();
}
for(const _ of buildTermIndex(GLOSSARY_TERMS,{peerGroups:TERM_PEER_GROUPS||[],taxonomy:TERM_TAXONOMY||[]})){}
async function loadReleaseTerms(){
  await releaseAssets.loadCatalogue("terms");
  const index=(async()=>{
    for(const _ of buildTermIndex(GLOSSARY_TERMS,releaseAssets.termRelations)){
      await new Promise(resolve=>setTimeout(resolve,0));
    }
  })();
  await Promise.all([index,releaseAssets.loadAllTerms()]);
}
function relationItems(term){
  if(RELATION_ITEMS_CACHE.has(term.id))return RELATION_ITEMS_CACHE.get(term.id);
  const map=new Map();const add=(name,type="used")=>{if(!name||name===term.name)return;const target=TERM_INDEX.get(name);if(target?.id===term.id)return;const key=target?.id||`missing:${name}`,actual=target?type:"pending",old=map.get(key);if(!old||RELATION_WEIGHT[actual]>RELATION_WEIGHT[old.type])map.set(key,{name:target?.name||name,type:actual,target});};
  const explanation=`${term.summary} ${term.detail}`,isMentioned=target=>[target.name,...(target.aliases||[]),...(target.linkAliases||[])].some(name=>explanation.includes(name));
  for(const raw of (term.related||[])){const name=typeof raw==="string"?raw:raw.name,type=typeof raw==="string"?"used":(raw.type||"used"),target=TERM_INDEX.get(name);if(!target)add(name,type);else if(type!=="used"||isMentioned(target))add(name,type);}
  for(const relation of (TERM_STRUCTURAL_RELATIONS.get(term.name)||[]))add(relation.name,relation.type);
  const items=[...map.values()].sort((a,b)=>({used:0,peer:1,parent:2,pending:3}[a.type]-{used:0,peer:1,parent:2,pending:3}[b.type])||a.name.localeCompare(b.name,"zh-CN"));RELATION_ITEMS_CACHE.set(term.id,items);return items;
}
function unresolvedTermDemands(){const names=new Set();for(const term of GLOSSARY_TERMS)for(const relation of relationItems(term))if(relation.type==="pending")names.add(relation.name);return [...names].sort((a,b)=>a.localeCompare(b,"zh-CN"));}
function termIsMentioned(term,target){const explanation=`${term.summary} ${term.detail}`;return [target.name,...(target.aliases||[]),...(target.linkAliases||[])].some(name=>explanation.includes(name));}
function visibleRelations(term){if(VISIBLE_RELATIONS_CACHE.has(term.id))return VISIBLE_RELATIONS_CACHE.get(term.id);const items=relationItems(term).filter(relation=>relation.target&&relation.type!=="used"&&!termIsMentioned(term,relation.target));VISIBLE_RELATIONS_CACHE.set(term.id,items);return items;}
function makeRelationButton(relation,onNavigate){const button=document.createElement("button");button.type="button";button.className=`term-link relation-${relation.type}`;button.textContent=relation.name;button.title={used:"本解释中引用的名词",peer:"与当前名词同级的概念",parent:"当前名词所属的上位概念"}[relation.type];button.onclick=()=>onNavigate(relation.target.name);return button;}

function notify(message,tone="info"){
  const notice=$("#appNotice");if(!notice)return;notice.textContent=message;notice.dataset.tone=tone;notice.hidden=false;clearTimeout(notify.timer);notify.timer=setTimeout(()=>{notice.hidden=true;},3600);
}
function withStudyResource(pending,action,control,onError){
  if(!pending)return action();
  if(control){control.disabled=true;control.setAttribute("aria-busy","true");}
  const done=()=>{if(control){control.disabled=false;control.removeAttribute("aria-busy");}};
  return pending.then(()=>{done();return action();},error=>{
    done();console.error(error);
    if(onError)onError();else notify("资料载入失败，请重试。","error");
  });
}
function resourceMarkers(group){return $$(`script[data-resource-group="${group}"][data-lazy-src]`);}
function resourceGroupLoaded(group){const markers=resourceMarkers(group);return markers.length>0&&markers.every(marker=>marker.dataset.resourceLoaded==="true");}
function loadResourceScript(marker){
  if(marker.dataset.resourceLoaded==="true")return Promise.resolve();const src=marker.dataset.lazySrc;if(resourceScriptPromises.has(src))return resourceScriptPromises.get(src);
  const promise=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src=src;script.async=false;marker.dataset.resourceState="loading";
    const fail=error=>{
      marker.dataset.resourceState="error";resourceScriptPromises.delete(src);
      delete marker.dataset.preloadRequested;
      script.remove();reject(error);
    };
    script.onload=()=>{
      try{contentLoading?.scriptReady(src);}catch(error){fail(error);return;}
      marker.dataset.resourceLoaded="true";marker.dataset.resourceState="loaded";resolve();
    };
    script.onerror=()=>fail(new Error(`无法载入 ${script.src}`));
    document.body.append(script);
  });
  resourceScriptPromises.set(src,promise);return promise;
}
function preloadResourceScripts(markers){
  if(location.protocol==="file:")return;
  for(const marker of markers){
    if(marker.dataset.resourceLoaded==="true"||marker.dataset.preloadRequested==="true")continue;
    const link=document.createElement("link");
    link.rel="preload";
    link.as="script";
    link.href=marker.dataset.lazySrc;
    marker.dataset.preloadRequested="true";
    link.onerror=()=>{delete marker.dataset.preloadRequested;link.remove();};
    document.head.append(link);
  }
}
function ensureResourceGroup(group){
  if(resourcePromises.has(group))return resourcePromises.get(group);
  const markers=resourceMarkers(group);if(!markers.length)return Promise.resolve();
  const preload=group==="hardware"||(contentLoading&&group==="algorithms");
  const style=releaseAssets?.loadStyle(group);
  if(style&&preload)preloadResourceScripts(markers.slice(0,4));
  const promise=markers.reduce((chain,marker,index)=>chain.then(()=>{
    if(preload)preloadResourceScripts(markers.slice(index,index+4));
    return loadResourceScript(marker);
  }),Promise.resolve(style)).catch(error=>{
    resourcePromises.delete(group);
    if(!contentLoading){console.error(error);notify("部分学习资料载入失败，请刷新后重试。","error");}
    throw error;
  });
  resourcePromises.set(group,promise);return promise;
}
function refreshTermLinks(){
  const visibleEntries=new Map(filtered.map(entry=>[entry.id,entry]));
  for(const card of $$("#cardList .study-card")){
    const entry=visibleEntries.get(card.dataset.id);
    if(!entry)continue;
    renderStructuredText($(".prompt",card),entry.prompt,{question:true});
    delete card.dataset.answerReady;
    if(!$(".answer",card).hidden)hydrateCardAnswer(card,entry);
  }
  const visibleTerms=new Map(GLOSSARY_TERMS.slice(0,firstPages.glossary).map(term=>[term.id,term]));
  for(const card of $$("#termList .term-card")){
    const term=visibleTerms.get(card.dataset.termId);
    if(!term)continue;
    renderLinkedText($(".term-short",card),term.summary,{quiet:true,excludeId:term.id});
    delete card.dataset.detailReady;
    if(!$(".term-detail",card).hidden)hydrateTermCard(card,term);
  }
}
function ensureResourceGroups(...groups){return Promise.all(groups.map(ensureResourceGroup));}
function finishProgressiveRender({control,remaining,visible,total,firstNew,focusSelector,label,append}){
  const hadFocus=document.activeElement===control;control.hidden=remaining<=0;control.textContent=remaining>0?`显示更多（${visible} / ${total}）`:"";
  if(append)$("#progressiveStatus").textContent=`${label}已显示 ${visible} / ${total}`;
  if(append&&hadFocus&&remaining<=0&&firstNew){const target=focusSelector?$(focusSelector,firstNew):firstNew;if(target){if(!target.matches("button,a,input,select,textarea,[tabindex]"))target.tabIndex=-1;requestAnimationFrame(()=>target.focus());}}
}

function blankState(){return {version:3,progress:{},custom:[],overrides:{},deleted:[],training:{}};}
function normalizeState(raw){
  const seedIds=new Set(releaseAssets?Object.keys(releaseAssets.metadata.cardTypes):SEED_ENTRIES.map(entry=>entry.id)),base=raw&&typeof raw==="object"?raw:{},custom=[],seenCustom=new Set();
  for(const entry of (Array.isArray(base.custom)?base.custom:[])){if(!entry||typeof entry!=="object"||!entry.id||seedIds.has(entry.id)||seenCustom.has(entry.id))continue;seenCustom.add(entry.id);custom.push(entry);}
  const overrides={};for(const [id,entry] of Object.entries(base.overrides&&typeof base.overrides==="object"?base.overrides:{}))if(seedIds.has(id)&&entry&&typeof entry==="object")overrides[id]=entry;
  const deleted=[...new Set((Array.isArray(base.deleted)?base.deleted:[]).filter(id=>seedIds.has(id)))],validIds=new Set([...seedIds,...custom.map(entry=>entry.id)]),progress={};
  for(const [id,value] of Object.entries(base.progress&&typeof base.progress==="object"?base.progress:{}))if(validIds.has(id)&&value&&typeof value==="object")progress[id]=value;
  const training=base.training&&typeof base.training==="object"&&!Array.isArray(base.training)?base.training:{};
  return {version:3,progress,custom,overrides,deleted,training};
}
function load(){try{return normalizeState(JSON.parse(localStorage.getItem(STORE)));}catch{return blankState();}}
function save({entriesChanged=false}={}){
  if(entriesChanged)entryCache=null;
  try{localStorage.setItem(STORE,JSON.stringify(state));return true;}catch(error){console.error(error);notify("进度保存失败，建议立即导出备份并检查浏览器存储空间。","error");return false;}
}
function entries(){if(entryCache)return entryCache;const deleted=new Set(state.deleted||[]),overrides=state.overrides||{};entryCache=[...SEED_ENTRIES.map(x=>overrides[x.id]||x),...(state.custom||[])].filter(x=>!deleted.has(x.id));return entryCache;}
function today(){const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
function addDays(n){const d=new Date();d.setDate(d.getDate()+n);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
function addedAtOf(entry){if(entry?.createdAt)return String(entry.createdAt).slice(0,10);const customMatch=entry?.id?.match(/^MY-(\d+)$/);if(customMatch){const d=new Date(Number(customMatch[1]));if(!Number.isNaN(d.getTime())){d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}}return /^OS-K4[3-8]$/.test(entry?.id||"")?"2026-07-07":"2026-07-06";}
function sourceKindOf(entry){if(entry?.sourceKind)return entry.sourceKind;const text=[entry?.source,...(entry?.tags||[])].filter(Boolean).join(" ");if(/(?:统考|考研)真题|\d{4}真题/.test(text))return "考研真题";if(/教材精选|^教材\s/.test(text))return "教材整理";return "练习题";}
function knowledgeScopeOf(entry){return entry?.knowledgeScope==="supplementary"?"supplementary":"syllabus";}
function sourceTagsOf(entry){return [...new Set(Array.isArray(entry?.sourceTags)?entry.sourceTags.filter(Boolean):[])];}
function sourceTagLabel(tag){return SOURCE_TAG_LABELS[tag]||`出处：${tag}`;}
function sourceTagBadgesHtml(entry){return sourceTagsOf(entry).map(tag=>`<span class="source-tag" title="${esc(entry?.source||sourceTagLabel(tag))}">${esc(sourceTagLabel(tag))}</span>`).join("");}
function normalizedSearchFields(groups){return groups.map(group=>group.flat(Infinity).filter(Boolean).map(value=>String(value).toLocaleLowerCase("zh-CN")).join("\u0000"));}
function entrySearchRank(entry,query){
  if(!query)return 0;let fields=ENTRY_SEARCH_CACHE.get(entry);if(!fields){fields=normalizedSearchFields([[entry.prompt],[entry.answer],[entry.examNote,entry.process,entry.rule,entry.cause,entry.qualityNote],[entry.id,entry.subject,entry.chapter,entry.skill,entry.source,sourceKindOf(entry),entry.tags,sourceTagsOf(entry),sourceTagsOf(entry).map(sourceTagLabel)]]);ENTRY_SEARCH_CACHE.set(entry,fields);}
  for(let rank=0;rank<fields.length;rank++)if(fields[rank].includes(query))return rank;return 99;
}
function pstate(id){return state.progress[id]||{level:null,reviews:0,next:""};}
function due(id){return StudyReview.isDue(pstate(id),today());}
function refreshProgressCard(id){
  const card=$(`.study-card[data-id="${CSS.escape(id)}"]`);if(!card)return;const progress=pstate(id);$(".level-badge",card).textContent=progress.level==null?"未评级":LEVELS[progress.level];$(".review-date",card).textContent=progress.level==null?"未学 · 尚未排期":`下次：${progress.next}`;$$(".ratings button",card).forEach(button=>{const selected=progress.level===+button.dataset.level;button.classList.toggle("active",selected);button.setAttribute("aria-pressed",String(selected));});
}
function rate(id,level){
  state.progress[id]=StudyReview.schedule(pstate(id),level,today());save();
  const needsRefilter=$("#levelFilter").value!=="all"||$("#dueFilter").value!=="all"||["review_asc","reviewed_desc"].includes($("#sortOrder").value);if(needsRefilter)applyFilters({resetLimit:false});else{refreshProgressCard(id);renderStats();}
}
function esc(value){const div=document.createElement("div");div.textContent=value??"";return div.innerHTML;}
function renderSourceLinks(container,entry){
  const source=typeof entry.source==="string"?entry.source.trim():"";
  container.replaceChildren();container.hidden=!source;if(!source)return;
  const title=document.createElement("strong");title.className="source-links-title";title.textContent="资料出处";
  const text=document.createElement("span");text.textContent=source;container.append(title,text);
}
function wrongLabel(entry){return entry.portfolioExample?"复盘示例":"错题";}
function causeLabel(entry){return entry.portfolioExample?"示例错因":"主错因";}
function linkedTermSpans(text){
  const spans=[];
  for(let start=0;start<text.length;){
    const surface=TERM_FORMS_BY_START.get(text[start])?.find(form=>text.startsWith(form,start));
    if(!surface){start++;continue;}
    const end=start+surface.length;
    if(StudyReview.allowTerm(text,start,surface))spans.push({start,end,term:TERM_INDEX.get(surface),surface,exact:true});
    start=end;
  }
  const exactSpans=[...spans];for(const right of exactSpans){const suffix=TERM_ELLIPSIS_SUFFIXES.find(item=>right.surface.endsWith(item));if(!suffix)continue;let cursor=right.start;
    while(cursor>0&&"、和与或及".includes(text[cursor-1])){const segmentEnd=cursor-1,candidates=(TERM_ELLIPSIS_BY_SUFFIX.get(suffix)||[]).filter(item=>segmentEnd>=item.prefix.length&&text.slice(segmentEnd-item.prefix.length,segmentEnd)===item.prefix);if(!candidates.length)break;const item=candidates.sort((a,b)=>b.prefix.length-a.prefix.length)[0],start=segmentEnd-item.prefix.length;if(exactSpans.some(span=>start<span.end&&segmentEnd>span.start))break;spans.push({start,end:segmentEnd,term:item.term,surface:text.slice(start,segmentEnd),exact:false});cursor=start;}
  }
  const selected=[];for(const span of spans.sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start)||Number(b.exact)-Number(a.exact))){if(selected.some(item=>span.start<item.end&&span.end>item.start))continue;selected.push(span);}return selected.sort((a,b)=>a.start-b.start);
}
function appendLinkedText(container,text,options={}){
  const {quiet=false,excludeId=null,onTerm=openTermDialog}=options,raw=String(text??""),spans=linkedTermSpans(raw);let cursor=0;for(const span of spans){if(span.start>cursor)container.append(document.createTextNode(raw.slice(cursor,span.start)));if(span.term.id===excludeId){container.append(document.createTextNode(raw.slice(span.start,span.end)));cursor=span.end;continue;}const button=document.createElement("button");button.type="button";button.className=quiet?"inline-term quiet":"inline-term";button.textContent=raw.slice(span.start,span.end);button.title=`查看“${span.term.name}”的名词解释`;button.onclick=()=>onTerm(span.term.name);container.append(button);cursor=span.end;}if(cursor<raw.length)container.append(document.createTextNode(raw.slice(cursor)));
}
function renderLinkedText(container,text,options={}){
  container.replaceChildren();appendLinkedText(container,text,options);
}
function parseChoicePrompt(text){
  const raw=String(text??"").replace(/\r/g,"").trim(),matches=[...raw.matchAll(/[A-H][.．、]\s*/g)].filter(match=>match.index===0||/[\s　。！？；;）)]/.test(raw[match.index-1]));if(matches.length<2)return null;
  const stem=raw.slice(0,matches[0].index).trim(),choices=matches.map((match,index)=>({label:`${match[0][0]}.`,text:raw.slice(match.index+match[0].length,matches[index+1]?.index??raw.length).trim()})).filter(choice=>choice.text);return stem&&choices.length>1?{stem,choices}:null;
}
function proseBlocks(text){
  const raw=String(text??"").replace(/\r/g,"").trim().replace(/([^\n])\s*([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳])/g,"$1\n$2").replace(/([。；;])\s*(\d+[)）])/g,"$1\n$2"),blocks=[];
  for(const line of raw.split(/\n+/).map(item=>item.trim()).filter(Boolean)){
    const item=line.match(/^([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]|\d+[.、)）]|[-•·])\s*(.*)$/);if(item){blocks.push({type:"item",marker:item[1],text:item[2]});continue;}
    const sentences=line.match(/[^。！？；]+[。！？；]?/g)?.map(sentence=>sentence.trim()).filter(Boolean)||[line];if(line.length<=180&&sentences.length<3){blocks.push({type:"paragraph",text:line});continue;}
    let group="",count=0;for(const sentence of sentences){if(group&&(group.length+sentence.length>145||count>=2)){blocks.push({type:"paragraph",text:group});group="";count=0;}group+=sentence;count++;}if(group)blocks.push({type:"paragraph",text:group});
  }
  return blocks;
}
function renderStructuredText(container,text,options={}){
  const {question=false,...linkOptions}=options;container.replaceChildren();container.classList.add("structured-text");
  const choicePrompt=question?parseChoicePrompt(text):null;if(choicePrompt){container.classList.add("choice-question");const stem=document.createElement("span"),list=document.createElement("span");stem.className="question-stem";list.className="choice-list";appendLinkedText(stem,choicePrompt.stem,linkOptions);for(const choice of choicePrompt.choices){const row=document.createElement("span"),label=document.createElement("span"),body=document.createElement("span");row.className="choice-row";label.className="choice-label";body.className="choice-text";label.textContent=choice.label;appendLinkedText(body,choice.text,linkOptions);row.append(label,body);list.append(row);}container.append(stem,list);return;}
  container.classList.remove("choice-question");for(const block of proseBlocks(text)){if(block.type==="item"){const row=document.createElement("div"),marker=document.createElement("span"),body=document.createElement("div");row.className="content-list-item";marker.className="content-marker";body.className="content-item-text";marker.textContent=block.marker;appendLinkedText(body,block.text,linkOptions);row.append(marker,body);container.append(row);}else{const paragraph=document.createElement("p");paragraph.className="content-paragraph";appendLinkedText(paragraph,block.text,linkOptions);container.append(paragraph);}}
}
function renderLabeledText(container,label,text,options={}){
  container.replaceChildren();const title=document.createElement("h4"),body=document.createElement("div");title.className="content-block-title";body.className="content-block-body";title.textContent=label;container.append(title,body);renderStructuredText(body,text,options);
}
function openTermDialog(name,{nested=false}={}){
  const term=TERM_INDEX.get(name),previous=currentModalTerm;
  if(!term||(nested&&(!previous||previous.id===term.id)))return;
  const request=++termRequest,dialog=$("#termDialog");
  return withStudyResource(releaseAssets?.termDetail(term),()=>{
    if(request!==termRequest)return;
    if(nested)termHistory.push(previous);else termHistory=[];
    renderTermDialog(term);if(!dialog.open)dialog.showModal();
  });
}
function renderTermDialog(term){
  currentModalTerm=term;$("#termBack").hidden=!termHistory.length;$("#termDialogName").textContent=term.name;$("#termDialogAlias").textContent=(term.aliases||[]).length?`又称：${term.aliases.join("、")}`:"";const typeBadge=$("#termDialogType");typeBadge.textContent=TERM_TYPE_LABELS[term.termType];typeBadge.className=`term-type-badge type-${term.termType}`;const openNested=name=>openTermDialog(name,{nested:true});renderLinkedText($("#termDialogSummary"),term.summary,{quiet:true,excludeId:term.id,onTerm:openNested});renderStructuredText($("#termDialogDetail"),term.detail,{quiet:true,excludeId:term.id,onTerm:openNested});
  const sourceBadges=$("#termDialogSources");sourceBadges.innerHTML=sourceTagBadgesHtml(term);sourceBadges.hidden=!sourceTagsOf(term).length;
  const examNote=$("#termDialogExamNote");examNote.hidden=!term.examNote;if(term.examNote)renderLabeledText(examNote,"考点提示",term.examNote,{quiet:true,excludeId:term.id,onTerm:openNested});
  const links=$("#termDialogLinks"),relations=visibleRelations(term),relatedBox=$(".term-dialog-related");links.innerHTML="";relatedBox.hidden=!relations.length;for(const relation of relations)links.append(makeRelationButton(relation,openNested));
}

function initOptions(){
  const activeSubjects=new Set(releaseAssets?.metadata.subjects||entries().map(e=>e.subject));
  const editor=$("#entrySubject"),filter=$("#subjectFilter"),quizSubjects=$("#quizSubjectOptions");
  for(const subject of Object.keys(SUBJECTS)){
    const option=document.createElement("option");
    option.value=option.textContent=subject;
    editor.append(option);
    quizSubjects.append(option.cloneNode(true));
    if(activeSubjects.has(subject))filter.append(option.cloneNode(true));
  }
}
function updateLibraryFilterSummary(){
  const summary=$("#libraryFilterSummary");if(!summary)return;
  const labels=["sourceKindFilter","sourceTagFilter","skillFilter","levelFilter","sortOrder"].flatMap(id=>{
    const field=$("#"+id);
    if(!field||field.value==="all"||field.value==="default")return [];
    return [field.selectedOptions?.[0]?.textContent||field.value];
  });
  summary.textContent=labels.length?labels.join(" · "):"未限定 · 默认顺序";
}
function getKnowledgeCardTitle(cardId){
  const entry=entries().find(item=>item.id===cardId&&item.type==="knowledge");
  return entry?.prompt||"";
}
function applyFilters({resetLimit=true,render=true}={}){
  updateLibraryFilterSummary();
  const preview=releaseAssets&&!releaseAssets.hasCatalogue("cards");
  const searching=$("#search").value.trim();
  const restricted=["typeFilter","sourceKindFilter","sourceTagFilter","subjectFilter","skillFilter","levelFilter","dueFilter"].some(id=>$("#"+id).value!=="all")||$("#sortOrder").value!=="default";
  const pending=(searching||(preview&&restricted))&&contentLoading?.waitFor("library");
  if(pending){
    $("#resultHint").textContent="知识与错题资料正在加载，进度见页面上方。";
    $("#loadMoreCards").hidden=true;
    return withStudyResource(pending,()=>applyFilters({resetLimit,render}),null,()=>{
      if($("#search").value.trim())$("#resultHint").textContent="卡片全文载入失败，请重新输入搜索词重试。";
    });
  }
  if(resetLimit)visibleLimits.library=preview?firstPages.library:PAGE_SIZES.library;
  const term=$("#search").value.trim().toLowerCase(), type=$("#typeFilter").value, sourceKind=$("#sourceKindFilter").value, sourceTag=$("#sourceTagFilter").value, subject=$("#subjectFilter").value, skill=$("#skillFilter").value, level=$("#levelFilter").value, dueMode=$("#dueFilter").value, sortOrder=$("#sortOrder").value, ranks=new Map(), originalOrder=new Map();
  filtered=entries().map((e,index)=>({e,index,rank:entrySearchRank(e,term)})).filter(({e,rank})=>{const p=pstate(e.id);return rank<99&&(type==="all"||e.type===type)&&(sourceKind==="all"||sourceKindOf(e)===sourceKind)&&(sourceTag==="all"||sourceTagsOf(e).includes(sourceTag))&&(subject==="all"||e.subject===subject)&&(skill==="all"||e.skill===skill)&&(level==="all"||(level==="unrated"?p.level==null:p.level===+level))&&(dueMode==="all"||(dueMode==="due"?due(e.id):p.level!=null&&!due(e.id)));}).map(({e,index,rank})=>{ranks.set(e.id,rank);originalOrder.set(e.id,index);return e;});
  const byId=(a,b)=>a.id.localeCompare(b.id,"zh-CN");
  const withRank=compare=>(a,b)=>(term?ranks.get(a.id)-ranks.get(b.id):0)||compare(a,b);
  if(sortOrder==="default")filtered.sort(withRank((a,b)=>originalOrder.get(a.id)-originalOrder.get(b.id)));
  if(sortOrder==="added_desc")filtered.sort(withRank((a,b)=>addedAtOf(b).localeCompare(addedAtOf(a))||byId(a,b)));
  if(sortOrder==="added_asc")filtered.sort(withRank((a,b)=>addedAtOf(a).localeCompare(addedAtOf(b))||byId(a,b)));
  if(sortOrder==="review_asc")filtered.sort(withRank((a,b)=>(pstate(a.id).next||"9999").localeCompare(pstate(b.id).next||"9999")||byId(a,b)));
  if(sortOrder==="reviewed_desc")filtered.sort(withRank((a,b)=>(pstate(b.id).last||"").localeCompare(pstate(a.id).last||"")||byId(a,b)));
  if(render){renderCards();renderStats();}
}
function renderStats(){
  const preview=releaseAssets&&!releaseAssets.hasCatalogue("cards");
  const deleted=new Set(state.deleted);
  const all=preview?Object.entries(releaseAssets.metadata.cardTypes).filter(([id])=>!deleted.has(id))
    .map(([id,wrong])=>state.overrides[id]||{id,type:wrong?"wrong":"knowledge"}).concat(state.custom):entries();
  const date=today(),searching=$("#search").value.trim(),shown=Math.min(visibleLimits.library,filtered.length);
  $("#totalCount").textContent=all.length;
  $("#dueCount").textContent=all.filter(e=>StudyReview.isDue(pstate(e.id),date)).length;
  $("#wrongCount").textContent=all.filter(e=>e.type==="wrong").length;
  $("#masteredCount").textContent=all.filter(e=>pstate(e.id).level===3).length;
  $("#resultHint").textContent=preview?`先显示 ${shown} 张，其他卡片正在加载`:`匹配 ${filtered.length} 张 · 已显示 ${shown} 张${searching?" · 题干命中优先":""} · 未学卡与到期卡分别安排`;
}
function hydrateCardAnswer(card,entry){
  if(card.dataset.answerReady==="true")return;renderStructuredText($(".answer-text",card),entry.answer);const examNote=$(".exam-note",card);examNote.hidden=!entry.examNote;if(entry.examNote)renderLabeledText(examNote,"考点提示",entry.examNote);const process=$(".process-block",card);process.hidden=!entry.process;if(entry.process)renderLabeledText(process,"关键过程",entry.process);
  const rule=$(".rule",card);rule.hidden=!entry.rule;if(entry.rule)renderLabeledText(rule,"防错规则",entry.rule);const quality=$(".quality-note",card);quality.hidden=!entry.qualityNote;if(entry.qualityNote)renderLabeledText(quality,"题目质量注释",entry.qualityNote);renderSourceLinks($(".source-links",card),entry);card.dataset.answerReady="true";
}
function renderCards({append=false}={}){
  const list=$("#cardList"),batch=document.createDocumentFragment(),visible=filtered.slice(0,visibleLimits.library),start=append?Math.min(list.children.length,visible.length):0;
  $("#emptyState").hidden=filtered.length>0||Boolean(releaseAssets&&!releaseAssets.hasCatalogue("cards"));
  for(const e of visible.slice(start)){const frag=$("#cardTemplate").content.cloneNode(true),card=$(".study-card",frag),p=pstate(e.id),answer=$(".answer",card),reveal=$(".reveal",card);card.dataset.id=e.id;card.classList.toggle("wrong",e.type==="wrong");
    const sourceKind=sourceKindOf(e),scope=e.type==="knowledge"?knowledgeScopeOf(e):null,scopeBadge=scope?`<span class="knowledge-scope scope-${scope}">${KNOWLEDGE_SCOPE_LABELS[scope]}</span>`:"";$(".meta",card).innerHTML=`<span class="type-mark">${e.type==="wrong"?wrongLabel(e):"知识"}</span><span class="source-kind ${sourceKind==="考研真题"?"exam":""}">${esc(sourceKind)}</span>${scopeBadge}${sourceTagBadgesHtml(e)}${esc(e.subject)} · ${esc(e.chapter)} · ${esc(e.skill)} · 录入 ${addedAtOf(e)}`;
    $(".level-badge",card).textContent=p.level==null?"未评级":LEVELS[p.level];renderStructuredText($(".prompt",card),e.prompt,{question:true});
    $(".tags",card).innerHTML=[...(e.tags||[]),...(e.cause&&!e.portfolioExample?[e.cause]:[])].map(t=>`<span>${esc(t)}</span>`).join("");
    const answerId=`card-answer-${String(e.id).replace(/[^\w-]/g,"-")}`;answer.id=answerId;reveal.setAttribute("aria-controls",answerId);reveal.setAttribute("aria-expanded","false");$(".review-date",card).textContent=p.level==null?"未学 · 尚未排期":`下次：${p.next}`;
    $$(".ratings button",card).forEach(b=>{const selected=p.level===+b.dataset.level;b.classList.toggle("active",selected);b.setAttribute("aria-pressed",String(selected));b.onclick=()=>rate(e.id,+b.dataset.level);});
    reveal.onclick=()=>{
      const opening=answer.hidden;
      return withStudyResource(opening&&releaseAssets?.cardDetail(e),()=>{
        if(opening)hydrateCardAnswer(card,e);
        answer.hidden=!opening;reveal.textContent=opening?"收起答案":"展开答案";
        reveal.setAttribute("aria-expanded",String(opening));
      },reveal);
    };
    appendDemoLink($(".card-tools",card),e);$(".edit",card).onclick=()=>openEditor(e);$(".delete",card).onclick=()=>removeEntry(e);batch.append(frag);
  }
  const firstNew=batch.firstElementChild;if(append)list.append(batch);else list.replaceChildren(batch);const remaining=filtered.length-visible.length;finishProgressiveRender({control:$("#loadMoreCards"),remaining,visible:visible.length,total:filtered.length,firstNew,focusSelector:".reveal",label:"知识与错题",append});
}
function osMindLayers(){
  return {
    syllabus:$("#mindShowSyllabus")?.checked!==false,
    supplementary:$("#mindShowSupplementary")?.checked===true,
    pitfalls:$("#mindShowPitfalls")?.checked!==false,
    tang:$("#mindShowTang")?.checked!==false
  };
}
function mindDisplayMode(subject){
  if(subject!=="操作系统")return $("#mindContentScope")?.value||"combined";
  const layers=osMindLayers(),knowledge=layers.syllabus||layers.supplementary;
  return knowledge&&layers.pitfalls?"combined":knowledge?"knowledge":layers.pitfalls?"pitfalls":"combined";
}
function mindKnowledgeEntryIndex(){
  const subject=$("#mindSubjectSelect")?.value,mode=mindDisplayMode(subject);
  if(subject==="操作系统"){
    const layers=osMindLayers();
    return new Map(entries().filter(entry=>entry.type==="knowledge"&&mode!=="pitfalls"&&layers[knowledgeScopeOf(entry)]&&(layers.tang||!sourceTagsOf(entry).includes("汤小丹"))).map(entry=>[entry.id,entry]));
  }
  const scope=$("#mindKnowledgeScope")?.value||"syllabus";
  return new Map(entries().filter(entry=>mode!=="pitfalls"&&entry.type==="knowledge"&&(scope==="all"||knowledgeScopeOf(entry)===scope)).map(entry=>[entry.id,entry]));
}
function mindPitfallEntryIndex(){const subject=$("#mindSubjectSelect")?.value,mode=mindDisplayMode(subject),items=typeof PITFALL_ENTRIES==="undefined"?[]:PITFALL_ENTRIES;return new Map(mode==="knowledge"||subject==="操作系统"&&!osMindLayers().pitfalls?[]:items.map(entry=>[entry.id,entry]));}
function openKnowledgeDialog(entry){
  if(!entry)return;
  const request=++knowledgeRequest;
  return withStudyResource(releaseAssets?.cardDetail(entry),()=>{
    if(request===knowledgeRequest)renderKnowledgeDialog(entry);
  });
}
function renderKnowledgeDialog(entry){
  const sourceLabel=sourceTagsOf(entry).map(sourceTagLabel).join(" · ");$("#knowledgeDialogMeta").textContent=(entry.type==="pitfall"?`易错小知识点 · ${entry.subject} · ${entry.chapter}`:entry.type==="wrong"?`${wrongLabel(entry)} · ${entry.subject} · ${entry.chapter} · ${sourceKindOf(entry)}`:`${KNOWLEDGE_SCOPE_LABELS[knowledgeScopeOf(entry)]} · ${entry.subject} · ${entry.chapter} · ${sourceKindOf(entry)}`)+(sourceLabel?` · ${sourceLabel}`:"");
  renderStructuredText($("#knowledgeDialogTitle"),entry.prompt,{question:true});renderStructuredText($("#knowledgeDialogAnswer"),entry.answer);
  const examNote=$("#knowledgeDialogExamNote");examNote.hidden=!entry.examNote;if(entry.examNote)renderLabeledText(examNote,"考点提示",entry.examNote);
  const process=$("#knowledgeDialogProcess");process.hidden=!entry.process;if(entry.process)renderLabeledText(process,"关键过程",entry.process);
  const cause=$("#knowledgeDialogCause");cause.hidden=entry.type!=="wrong"||!entry.cause;if(!cause.hidden)renderLabeledText(cause,causeLabel(entry),entry.cause);
  const rule=$("#knowledgeDialogRule");rule.hidden=!entry.rule;if(entry.rule)renderLabeledText(rule,"防错规则",entry.rule);
  const quality=$("#knowledgeDialogQuality");quality.hidden=!entry.qualityNote;if(entry.qualityNote)renderLabeledText(quality,"题目质量注释",entry.qualityNote);
  renderSourceLinks($("#knowledgeDialogSource"),entry);
  const demoSlot=$("#knowledgeDialogDemo");demoSlot.replaceChildren();appendDemoLink(demoSlot,entry);demoSlot.hidden=!demoSlot.children.length;
  const dialog=$("#knowledgeDialog");if(!dialog.open)dialog.showModal();
}

document.addEventListener("mechanism-process-open-card",event=>{
  const cardId=event.detail?.cardId,target=entries().find(entry=>entry.id===cardId&&entry.type==="knowledge");
  if(target)openKnowledgeDialog(target);
  else notify(`没有找到关联知识卡：${cardId}`,"error");
});
function normalizeMindTitle(title){return String(title||"").normalize("NFKC").replace(/\s+/g,"").replace(/已(?:完整)?整理/g,"").replace(/[（(](?:未|仅|教材|当前).*?[）)]/g,"").replace(/[（(][）)]/g,"");}
function mindSectionNumber(title){return normalizeMindTitle(title).match(/^(\d+(?:\.\d+)*)/)?.[1]||"";}
function mindStructuralKey(title){
  const text=normalizeMindTitle(title),chapter=text.match(/^第?(\d+)章/),section=text.match(/^(\d+(?:\.\d+)*)/);
  if(chapter)return `chapter:${chapter[1]}`;if(section)return `section:${section[1]}`;return `title:${text}`;
}
function cloneMindNode(node,entryKind="knowledge"){
  const cloned={...node,children:(node.children||[]).map(child=>cloneMindNode(child,entryKind)),knowledgeEntryIds:[],pitfallEntryIds:[]};delete cloned.entryIds;delete cloned.entryKind;
  cloned[`${entryKind}EntryIds`]=[...(node.entryIds||[])];return cloned;
}
function mindTitleBody(title){return normalizeMindTitle(title).replace(/^第?\d+章/,"").replace(/^\d+(?:\.\d+)*/,"").replace(/[^\u3400-\u9fffA-Za-z0-9]/g,"");}
function mindTitleAffinity(left,right){
  const a=mindTitleBody(left),b=mindTitleBody(right);let best=0;
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){let length=0;while(a[i+length]&&a[i+length]===b[j+length])length++;if(length>best)best=length;}
  return best;
}
function findMatchingMindNode(nodes,incoming){
  const exact=nodes.find(node=>normalizeMindTitle(node.title)===normalizeMindTitle(incoming.title));if(exact)return exact;
  const key=mindStructuralKey(incoming.title),sameKey=nodes.filter(node=>mindStructuralKey(node.title)===key);if(sameKey.length===1)return sameKey[0];
  const ranked=sameKey.map(node=>({node,score:mindTitleAffinity(node.title,incoming.title)})).sort((a,b)=>b.score-a.score);return ranked[0]?.score>=3&&ranked[0].score>ranked[1]?.score?ranked[0].node:null;
}
function placeMindNode(nodes,incoming){
  const match=findMatchingMindNode(nodes,incoming);if(match){mergeMindNode(match,incoming);return match;}
  const incomingSection=mindSectionNumber(incoming.title),containers=nodes.filter(node=>{const section=mindSectionNumber(node.title);return section&&incomingSection.startsWith(`${section}.`);}).sort((a,b)=>mindSectionNumber(b.title).length-mindSectionNumber(a.title).length);
  if(containers.length)return placeMindNode(containers[0].children,incoming);
  nodes.push(incoming);return incoming;
}
function mergeMindNode(target,incoming){
  target.knowledgeEntryIds.push(...(incoming.knowledgeEntryIds||[]));target.pitfallEntryIds.push(...(incoming.pitfallEntryIds||[]));
  for(const child of (incoming.children||[]))placeMindNode(target.children,child);
  return target;
}
function mindDescendants(node,out=[]){for(const child of (node.children||[])){out.push(child);mindDescendants(child,out);}return out;}
function pitfallSubsectionTarget(node,entry){
  const key=mindStructuralKey(entry.chapter),candidates=mindDescendants(node,[]).filter(candidate=>mindStructuralKey(candidate.title)===key);if(!candidates.length)return null;
  const exact=candidates.find(candidate=>normalizeMindTitle(candidate.title)===normalizeMindTitle(entry.chapter));if(exact)return exact;if(candidates.length===1)return candidates[0];
  const clue=[entry.chapter,entry.prompt,...(entry.tags||[])].join(""),ranked=candidates.map(candidate=>({candidate,score:mindTitleAffinity(candidate.title,clue)})).sort((a,b)=>b.score-a.score);
  return ranked[0]?.score>=3&&ranked[0].score>ranked[1]?.score?ranked[0].candidate:null;
}
function routePitfallsIntoSubsections(root,addFallback){
  const pitfallIndex=new Map((typeof PITFALL_ENTRIES==="undefined"?[]:PITFALL_ENTRIES).map(entry=>[entry.id,entry]));
  const visit=node=>{
    const remaining=[];for(const id of (node.pitfallEntryIds||[])){const entry=pitfallIndex.get(id),target=entry?pitfallSubsectionTarget(node,entry):null;if(target)target.pitfallEntryIds.push(id);else remaining.push(id);}node.pitfallEntryIds=remaining;
    for(const child of (node.children||[]))visit(child);
    if(addFallback&&node.children?.length&&node.pitfallEntryIds.length){node.children.push({title:"易错点（未细分）",children:[],knowledgeEntryIds:[],pitfallEntryIds:node.pitfallEntryIds,isPitfallFallback:true});node.pitfallEntryIds=[];}
  };
  visit(root);return root;
}
function mindOutlineFor(subject,kind){
  const outlines=kind==="pitfall"?(typeof PITFALL_OUTLINES!=="undefined"?PITFALL_OUTLINES:[PITFALL_OUTLINE]):(typeof MIND_MAP_OUTLINES!=="undefined"?MIND_MAP_OUTLINES:[MIND_MAP_OUTLINE]);
  return outlines.find(item=>item.subject===subject);
}
const COMBINED_MIND_CACHE=new Map();
function combinedMindOutline(subject,mode){
  const cacheKey=`${subject}\u0000${mode}`;if(COMBINED_MIND_CACHE.has(cacheKey))return COMBINED_MIND_CACHE.get(cacheKey);
  const knowledge=mindOutlineFor(subject,"knowledge"),pitfall=mindOutlineFor(subject,"pitfall");
  if(!pitfall){const result=knowledge?{...knowledge,children:(knowledge.children||[]).map(node=>cloneMindNode(node,"knowledge"))}:null;COMBINED_MIND_CACHE.set(cacheKey,result);return result;}
  if(!knowledge){const onlyPitfalls={...pitfall,children:(pitfall.children||[]).map(node=>cloneMindNode(node,"pitfall")),knowledgeEntryIds:[],pitfallEntryIds:[]},result=routePitfallsIntoSubsections(onlyPitfalls,mode!=="knowledge");COMBINED_MIND_CACHE.set(cacheKey,result);return result;}
  const children=(knowledge.children||[]).map(node=>cloneMindNode(node,"knowledge"));
  for(const rawChapter of (pitfall.children||[]))placeMindNode(children,cloneMindNode(rawChapter,"pitfall"));
  const result=routePitfallsIntoSubsections({subject,title:`${subject}知识与易错点体系`,outlineLabel:`${knowledge.outlineLabel} · 知识与易错点按同一小节合流`,children,knowledgeEntryIds:[],pitfallEntryIds:[]},mode!=="knowledge");COMBINED_MIND_CACHE.set(cacheKey,result);return result;
}
function mindNodeCounts(node,indexes,cache=new WeakMap()){
  if(cache.has(node))return cache.get(node);
  const counts={knowledge:(node.knowledgeEntryIds||[]).filter(id=>indexes.knowledge.has(id)).length,pitfall:(node.pitfallEntryIds||[]).filter(id=>indexes.pitfall.has(id)).length};
  for(const child of (node.children||[])){const childCounts=mindNodeCounts(child,indexes,cache);counts.knowledge+=childCounts.knowledge;counts.pitfall+=childCounts.pitfall;}
  cache.set(node,counts);return counts;
}
function mindCountLabel(counts){const parts=[];if(counts.knowledge)parts.push(`${counts.knowledge} 个知识点`);if(counts.pitfall)parts.push(`${counts.pitfall} 条易错点`);return parts.join(" · ")||"仅目录骨架 · 未录入";}
function renderMindLeaf(entry,kind){
  const button=document.createElement("button"),title=document.createElement("span"),badges=document.createElement("span"),badge=document.createElement("small");button.type="button";button.className=`mind-leaf${kind==="pitfall"?" pitfall-leaf":""}`;title.className="mind-leaf-title";badges.className="mind-leaf-badges";title.textContent=entry.prompt;
  if(kind==="pitfall"){badge.className="pitfall-badge";badge.textContent="易错边界";button.setAttribute("aria-label",`查看易错边界：${entry.prompt}`);}else{const scope=knowledgeScopeOf(entry);badge.className=`mind-importance-badge scope-${scope}`;badge.textContent=KNOWLEDGE_SCOPE_LABELS[scope];button.setAttribute("aria-label",`查看${KNOWLEDGE_SCOPE_LABELS[scope]}：${entry.prompt}`);}
  badges.append(badge);for(const tag of sourceTagsOf(entry)){const source=document.createElement("small");source.className="source-tag";source.textContent=sourceTagLabel(tag);source.title=entry.source||sourceTagLabel(tag);badges.append(source);}button.append(title,badges);button.onclick=()=>openKnowledgeDialog(entry);return button;
}
function renderMindBranch(node,indexes,depth=0,countCache=new WeakMap()){
  const counts=mindNodeCounts(node,indexes,countCache),total=counts.knowledge+counts.pitfall,visibleKnowledge=(node.knowledgeEntryIds||[]).filter(id=>indexes.knowledge.has(id)),visiblePitfalls=(node.pitfallEntryIds||[]).filter(id=>indexes.pitfall.has(id)),hasChildren=(node.children||[]).length>0||visibleKnowledge.length>0||visiblePitfalls.length>0;
  if(!hasChildren){const skeleton=document.createElement("div"),label=document.createElement("span"),stateLabel=document.createElement("small"),hasReferences=(node.knowledgeEntryIds||[]).length+(node.pitfallEntryIds||[]).length>0;skeleton.className=`mind-skeleton mind-depth-${Math.min(depth,4)}`;label.textContent=node.title;stateLabel.textContent=hasReferences?"当前筛选下无条目":"仅目录骨架 · 未录入";skeleton.append(label,stateLabel);return skeleton;}
  const details=document.createElement("details"),pitfallOnly=counts.pitfall>0&&!counts.knowledge;details.className=`mind-branch mind-depth-${Math.min(depth,4)}${pitfallOnly?" mind-pitfall-branch":""}`;details.open=depth===0||node.id==="os-ch1"||node.id==="ds-ch1";
  const summary=document.createElement("summary"),label=document.createElement("span"),count=document.createElement("small");
  label.textContent=node.title;count.textContent=total?mindCountLabel(counts):"仅目录骨架 · 未录入";summary.append(label,count);details.append(summary);
  const children=document.createElement("div");children.className="mind-children";let hydrated=false;
  const ensureChildren=()=>{if(hydrated)return;hydrated=true;for(const child of (node.children||[]))children.append(renderMindBranch(child,indexes,depth+1,countCache));for(const id of visibleKnowledge)children.append(renderMindLeaf(indexes.knowledge.get(id),"knowledge"));for(const id of visiblePitfalls)children.append(renderMindLeaf(indexes.pitfall.get(id),"pitfall"));details.append(children);};
  details.__ensureMindChildren=ensureChildren;details.addEventListener("toggle",()=>{if(details.open)ensureChildren();});if(details.open)ensureChildren();return details;
}
function renderMap(){
  const selected=$("#mindSubjectSelect")?.value,isOs=selected==="操作系统",mode=mindDisplayMode(selected),outline=combinedMindOutline(selected,mode),map=$("#mindMap"),scopeField=$("#mindKnowledgeScope")?.closest(".mind-filter");
  $$(".legacy-mind-filter").forEach(field=>field.hidden=isOs);$("#mindOsLayers").hidden=!isOs;$("#mindTangLegend").hidden=!isOs;
  $("#mindKnowledgeScope").disabled=!isOs&&mode==="pitfalls";scopeField?.classList.toggle("field-disabled",!isOs&&mode==="pitfalls");map.replaceChildren();
  if(!outline){$("#mindSubject").textContent=selected||"";$("#mindOutlineLabel").textContent="当前科目暂无可用导图";return;}
  const indexes={knowledge:mindKnowledgeEntryIndex(),pitfall:mindPitfallEntryIndex()};$("#mindSubject").textContent=outline.subject;$("#mindOutlineLabel").textContent=outline.outlineLabel||"";map.setAttribute("aria-label",`${outline.subject}知识与易错点思维导图`);
  map.append(renderMindBranch({title:outline.title,children:outline.children,knowledgeEntryIds:[],pitfallEntryIds:[]},indexes,0,new WeakMap()));
}
function pitfallSearchRank(entry,query){
  if(!query)return 0;let fields=PITFALL_SEARCH_CACHE.get(entry);if(!fields){fields=normalizedSearchFields([[entry.prompt],[entry.answer],[entry.rule],[entry.subject,entry.chapter,entry.source,entry.tags]]);PITFALL_SEARCH_CACHE.set(entry,fields);}
  for(let rank=0;rank<fields.length;rank++)if(fields[rank].includes(query))return rank;return 99;
}
function matchingPitfalls(){
  const query=$("#pitfallSearch").value.trim().toLowerCase(),subject=$("#pitfallSubject").value,chapter=$("#pitfallChapter").value;
  return PITFALL_ENTRIES.map((entry,index)=>({entry,index,rank:pitfallSearchRank(entry,query)})).filter(item=>item.rank<99&&(subject==="all"||item.entry.subject===subject)&&(chapter==="all"||item.entry.chapter===chapter)).sort((a,b)=>a.rank-b.rank||a.index-b.index).map(item=>item.entry);
}
function syncPitfallChapters(){
  const subject=$("#pitfallSubject").value,select=$("#pitfallChapter"),previous=select.value,chapters=[...new Set(PITFALL_ENTRIES.filter(entry=>subject==="all"||entry.subject===subject).map(entry=>entry.chapter))];select.replaceChildren(new Option("全部章节","all"));for(const chapter of chapters)select.append(new Option(chapter,chapter));select.value=chapters.includes(previous)?previous:"all";
}
function initPitfalls(){
  if($("#pitfallChapter").dataset.ready==="true")return;for(const subject of [...new Set(PITFALL_ENTRIES.map(entry=>entry.subject))])$("#pitfallSubject").append(new Option(subject,subject));syncPitfallChapters();$("#pitfallChapter").dataset.ready="true";
  $("#pitfallTotalCount").textContent=PITFALL_ENTRIES.length;
}
function renderPitfalls({append=false}={}){
  const items=matchingPitfalls(),visible=items.slice(0,visibleLimits.pitfalls),list=$("#pitfallList"),batch=document.createDocumentFragment(),start=append?Math.min(list.children.length,visible.length):0;$("#pitfallVisibleCount").textContent=items.length;$("#pitfallEmpty").hidden=items.length>0;
  for(const entry of visible.slice(start)){const article=document.createElement("article"),meta=document.createElement("div"),title=document.createElement("h3"),answer=document.createElement("div"),rule=document.createElement("blockquote"),tags=document.createElement("div"),sources=document.createElement("div");article.className="pitfall-card";meta.className="meta";meta.textContent=`${entry.subject} · ${entry.chapter} · 录入 ${entry.createdAt}`;renderStructuredText(title,entry.prompt,{question:true});answer.className="pitfall-answer";renderStructuredText(answer,entry.answer);rule.className="rule";renderLabeledText(rule,"防错规则",entry.rule);tags.className="tags";tags.innerHTML=(entry.tags||[]).map(tag=>`<span>${esc(tag)}</span>`).join("");renderSourceLinks(sources,entry);article.append(meta,title,answer,rule,tags,sources);batch.append(article);}
  const firstNew=batch.firstElementChild;if(append)list.append(batch);else list.replaceChildren(batch);const remaining=items.length-visible.length;finishProgressiveRender({control:$("#loadMorePitfalls"),remaining,visible:visible.length,total:items.length,firstNew,label:"易错点",append});
}
function initMindSubjectOptions(){
  const knowledgeOutlines=typeof MIND_MAP_OUTLINES!=="undefined"?MIND_MAP_OUTLINES:[MIND_MAP_OUTLINE],pitfallOutlines=typeof PITFALL_OUTLINES!=="undefined"?PITFALL_OUTLINES:[PITFALL_OUTLINE],subjects=[...new Set([...knowledgeOutlines,...pitfallOutlines].map(outline=>outline.subject))],select=$("#mindSubjectSelect");
  const previous=select.value;select.replaceChildren();for(const subject of subjects){const option=document.createElement("option");option.value=option.textContent=subject;select.append(option);}if(subjects.includes(previous))select.value=previous;
}
function renderAll(){applyFilters({resetLimit:false});if(activeView==="map"&&resourcePromises.has("outlines")&&resourcePromises.has("pitfalls"))Promise.all([resourcePromises.get("outlines"),resourcePromises.get("pitfalls")]).then(renderMap).catch(()=>{});}
function viewLoadTarget(name){return name==="library"?$("#cardList"):name==="glossary"?$("#termList"):name==="pitfalls"?$("#pitfallList"):name==="map"?$("#mindMap"):name==="hardware"?$("#hardwareSceneHost"):name==="processes"?$("#processCanvas"):name==="algorithms"?$("#algorithmLoadState"):null;}
function showViewLoadState(target,message){if(target.id==="algorithmLoadState"){target.hidden=false;target.textContent=message;return;}const status=document.createElement("p");status.className="view-load-state";status.setAttribute("role","status");status.textContent=message;if(target.id==="processCanvas"){target.querySelectorAll(".view-load-state").forEach(item=>item.remove());target.append(status);}else target.replaceChildren(status);}
function showViewLoadError(name){
  if(contentLoading&&name==="hardware"&&resourceGroupLoaded("hardware"))return;
  const target=viewLoadTarget(name);if(!target)return;const box=document.createElement("div"),message=document.createElement("p"),retry=document.createElement("button");box.className="view-load-state";box.setAttribute("role","alert");message.textContent=contentLoading?"资料载入失败，请使用上方进度区的重试入口。":"资料载入失败，请检查文件是否完整后重试。";retry.type="button";retry.textContent="重新载入";retry.hidden=!!contentLoading;retry.onclick=()=>{initializedViews.delete(name);prepareView(name);};if(name==="algorithms"){target.hidden=false;target.textContent=message.textContent;target.append(" ",retry);$("#algorithmLabHost")?.removeAttribute("aria-busy");return;}box.append(message,retry);if(name==="processes"){const controls=target.querySelector(".process-zoom-controls");target.replaceChildren(...(controls?[controls]:[]),box);}else target.replaceChildren(box);
}
async function initializeView(name){
  const pending=name!=="library"&&name!=="glossary"&&contentLoading?.waitFor(name);
  if(pending){
    const target=viewLoadTarget(name);
    if(target&&(name!=="hardware"||!resourceGroupLoaded("hardware"))){
      showViewLoadState(target,"此板块准备中，可在页面上方查看进度。");
    }
    await pending;
    if(activeView!==name)return;
  }
  if(name==="library"){applyFilters();initializedViews.add(name);return;}
  if(name==="glossary"){
    if(activeView===name){await renderGlossary();initializedViews.add(name);}return;
  }
  if(name==="pitfalls"){
    const list=$("#pitfallList");list.setAttribute("aria-busy","true");showViewLoadState(list,"正在载入易错点索引…");await ensureResourceGroup("pitfalls");initPitfalls();if(activeView===name){renderPitfalls();initializedViews.add(name);}list.removeAttribute("aria-busy");return;
  }
  if(name==="map"){
    const map=$("#mindMap");map.setAttribute("aria-busy","true");showViewLoadState(map,"正在组合知识点与易错点导图…");await ensureResourceGroups("outlines","pitfalls");initPitfalls();initMindSubjectOptions();if(activeView===name){renderMap();initializedViews.add(name);}map.removeAttribute("aria-busy");return;
  }
  if(name==="hardware"){
    if(resourceGroupLoaded("hardware")){window.HardwareStructure?.fit();initializedViews.add(name);return;}
    const host=$("#hardwareSceneHost");host.setAttribute("aria-busy","true");showViewLoadState(host,"正在载入硬件结构图…");await ensureResourceGroup("hardware");host.removeAttribute("aria-busy");initializedViews.add(name);
  }
  if(name==="processes"){
    const host=$("#processCanvas");host.setAttribute("aria-busy","true");showViewLoadState(host,"正在载入机制过程…");await ensureResourceGroup("processes");window.MechanismProcesses?.mount();host.removeAttribute("aria-busy");initializedViews.add(name);
  }
  if(name==="algorithms"){
    const host=$("#algorithmLabHost"),status=$("#algorithmLoadState");host.setAttribute("aria-busy","true");showViewLoadState(status,"正在载入算法实验台…");await ensureResourceGroup("algorithms");window.AlgorithmLabs?.mount();status.hidden=true;status.textContent="";host.removeAttribute("aria-busy");initializedViews.add(name);
  }
}
function prepareView(name){
  if(initializedViews.has(name))return Promise.resolve();
  if(viewInitPromises.has(name))return viewInitPromises.get(name);
  const promise=initializeView(name).catch(error=>{const target=viewLoadTarget(name);target?.removeAttribute("aria-busy");initializedViews.delete(name);showViewLoadError(name);console.error(error);}).finally(()=>viewInitPromises.delete(name));
  viewInitPromises.set(name,promise);return promise;
}
function showView(name,{restoreScroll=true,force=false}={}){
  const allowed=new Set(["library","glossary","map","hardware","processes","algorithms","pitfalls"]);if(!allowed.has(name))name="library";if(!force&&activeView===name)return;if(activeView&&activeView!==name)viewScrollPositions.set(activeView,window.scrollY);
  if(activeView==="processes"&&name!=="processes")window.MechanismProcesses?.pause?.();
  if(activeView==="algorithms"&&name!=="algorithms")window.AlgorithmLabs?.pause?.();
  activeView=name;try{sessionStorage.setItem(VIEW_STORE,name);}catch{}
  if(location.protocol!=="file:")try{
    const viewUrl=new URL(location.href);
    viewUrl.searchParams.set("view",name);
    history.replaceState(null,"",viewUrl);
  }catch{
    // 部分网页容器限制地址栏更新，栏目仍可以正常切换。
  }
  $$('[data-view]').forEach(button=>{const selected=button.dataset.view===name;button.classList.toggle("active",selected);button.setAttribute("aria-selected",String(selected));button.tabIndex=selected?0:-1;});
  $$('.view').forEach(view=>{const selected=view.id===`${name}View`;view.classList.toggle("active",selected);view.hidden=!selected;});
  if(name==="hardware")window.HardwareStructure?.fit();
  prepareView(name);const activeTab=$(`[data-view="${name}"]`);activeTab?.scrollIntoView({block:"nearest",inline:"nearest"});
  if(restoreScroll)requestAnimationFrame(()=>window.scrollTo({top:viewScrollPositions.get(name)??0,behavior:"auto"}));
}

function initGlossary(){
  const categories=releaseAssets?.metadata.termCategories||[...new Set(GLOSSARY_TERMS.map(term=>term.category))];
  for(const category of categories){const option=document.createElement("option");option.value=option.textContent=category;$("#termCategory").append(option);}
  $("#termTotalCount").textContent=releaseAssets?.metadata.termCount??GLOSSARY_TERMS.length;
}
function termSearchRank(term,query){
  if(!query)return 0;let index=TERM_SEARCH_CACHE.get(term);if(!index){index={names:[term.name,...(term.aliases||[])].map(value=>value.toLocaleLowerCase("zh-CN")),summary:String(term.summary||"").toLocaleLowerCase("zh-CN"),detail:[term.detail,term.examNote,term.category,term.source,sourceTagsOf(term),sourceTagsOf(term).map(sourceTagLabel)].filter(Boolean).join("\u0000").toLocaleLowerCase("zh-CN"),relations:null};TERM_SEARCH_CACHE.set(term,index);}
  if(index.names.some(name=>name===query))return 0;if(index.names.some(name=>name.startsWith(query)))return 1;if(index.names.some(name=>name.includes(query)))return 2;if(index.summary.includes(query))return 3;if(index.detail.includes(query))return 4;if(index.relations==null)index.relations=visibleRelations(term).map(relation=>relation.name).join("\u0000").toLocaleLowerCase("zh-CN");return index.relations.includes(query)?5:99;
}
const GLOBAL_KIND_LABELS=Object.freeze({knowledge:"知识卡",wrong:"错题卡",pitfall:"易错点",term:"名词解释"});
let globalSearchRun=0,globalSearchActiveIndex=-1,globalSearchTimer=null,globalSearchRenderedQuery="",globalSearchRenderedType="",globalSearchFocusSuppressed=false;
function globalSearchSnippet(text,query,maxLength=112){
  const raw=String(text||"").replace(/\s+/g," ").trim();if(raw.length<=maxLength)return raw;
  const at=raw.toLowerCase().indexOf(query),start=Math.max(0,at<0?0:at-Math.floor(maxLength*.28)),prefix=start?"…":"",slice=raw.slice(start,start+maxLength);
  return `${prefix}${slice}${start+maxLength<raw.length?"…":""}`;
}
function globalSearchItems(query,type="all"){
  const items=[],allow=kind=>type==="all"||type===kind;
  for(const entry of entries()){
    const kind=entry.type==="wrong"?"wrong":"knowledge";if(!allow(kind))continue;
    const rank=entrySearchRank(entry,query);if(rank===99)continue;
    items.push({kind,rank,title:entry.prompt,snippet:globalSearchSnippet(entry.answer||entry.process||entry.rule,query),meta:`${entry.subject} · ${entry.chapter}${kind==="knowledge"?` · ${KNOWLEDGE_SCOPE_LABELS[knowledgeScopeOf(entry)]}`:""}`,entry});
  }
  if(allow("pitfall")&&typeof PITFALL_ENTRIES!=="undefined")for(const entry of PITFALL_ENTRIES){const rank=pitfallSearchRank(entry,query);if(rank===99)continue;items.push({kind:"pitfall",rank,title:entry.prompt,snippet:globalSearchSnippet(entry.answer||entry.rule,query),meta:`${entry.subject} · ${entry.chapter}`,entry});}
  if(allow("term"))for(const term of GLOSSARY_TERMS){const rank=termSearchRank(term,query);if(rank===99)continue;items.push({kind:"term",rank,title:term.name,snippet:globalSearchSnippet(term.summary||term.detail,query),meta:`${term.category} · ${TERM_TYPE_LABELS[term.termType]}`,entry:term});}
  const kindOrder={knowledge:0,wrong:1,pitfall:2,term:3};return items.sort((a,b)=>a.rank-b.rank||a.title.length-b.title.length||kindOrder[a.kind]-kindOrder[b.kind]||a.title.localeCompare(b.title,"zh-CN"));
}
function closeGlobalSearch({focus=false}={}){
  clearTimeout(globalSearchTimer);globalSearchTimer=null;globalSearchRun++;globalSearchRenderedQuery="";globalSearchRenderedType="";globalSearchActiveIndex=-1;
  const input=$("#globalSearch"),panel=$("#globalSearchPanel");panel.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");$$(".global-search-result",panel).forEach(button=>{button.classList.remove("is-selected");button.setAttribute("aria-selected","false");});if(focus)input.focus({preventScroll:true});
}
function openGlobalSearchResult(item){
  closeGlobalSearch();globalSearchFocusSuppressed=true;$("#globalSearch").focus({preventScroll:true});globalSearchFocusSuppressed=false;
  if(item.kind==="term")openTermDialog(item.entry.name);else openKnowledgeDialog(item.entry);
}
async function renderGlobalSearch(){
  const run=++globalSearchRun;
  const input=$("#globalSearch"),panel=$("#globalSearchPanel"),results=$("#globalSearchResults"),empty=$("#globalSearchEmpty"),clear=$("#clearGlobalSearch"),query=input.value.trim().toLowerCase();
  clear.hidden=!query;input.setAttribute("aria-expanded",String(Boolean(query)));if(!query){results.replaceChildren();$("#globalSearchSummary").textContent="";closeGlobalSearch();return;}
  const type=$("#globalSearchType").value;globalSearchRenderedQuery="";globalSearchRenderedType="";globalSearchActiveIndex=-1;input.removeAttribute("aria-activedescendant");
  const pending=[];
  if(contentLoading){
    if(type==="all"||type==="knowledge"||type==="wrong")pending.push(contentLoading.waitFor("library"));
    if(type==="all"||type==="term")pending.push(contentLoading.waitFor("glossary"));
    if(type==="all"||type==="pitfall")pending.push(contentLoading.waitFor("pitfalls"));
  }else if((type==="all"||type==="pitfall")&&!resourceGroupLoaded("pitfalls")){
    pending.push(ensureResourceGroup("pitfalls").then(initPitfalls));
  }
  if(pending.some(Boolean)){
    panel.hidden=false;empty.hidden=true;results.replaceChildren();$("#globalSearchSummary").textContent="正在载入全文搜索资料…";
    try{await Promise.all(pending);}catch{if(run===globalSearchRun)$("#globalSearchSummary").textContent="搜索资料载入失败，请重试。";return;}
    if(run!==globalSearchRun||query!==input.value.trim().toLowerCase()||type!==$("#globalSearchType").value)return;
  }
  const allItems=globalSearchItems(query,type),visible=allItems.slice(0,80);panel.hidden=false;results.replaceChildren();empty.hidden=allItems.length>0;globalSearchActiveIndex=-1;input.removeAttribute("aria-activedescendant");
  globalSearchRenderedQuery=query;globalSearchRenderedType=type;
  $("#globalSearchSummary").textContent=allItems.length>visible.length?`找到 ${allItems.length} 项，显示最相关的前 ${visible.length} 项`:`找到 ${allItems.length} 项`;
  visible.forEach((item,index)=>{const button=document.createElement("button"),badge=document.createElement("span"),body=document.createElement("span"),title=document.createElement("strong"),snippet=document.createElement("span"),meta=document.createElement("small");button.type="button";button.id=`global-search-result-${index}`;button.setAttribute("role","option");button.setAttribute("aria-selected","false");button.className=`global-search-result global-kind-${item.kind}`;badge.className="global-search-kind";badge.textContent=GLOBAL_KIND_LABELS[item.kind];body.className="global-search-result-body";title.textContent=item.title;snippet.textContent=item.snippet;meta.textContent=item.meta;body.append(title,snippet,meta);button.append(badge,body);button.onclick=()=>openGlobalSearchResult(item);results.append(button);});
}
function moveGlobalSearchSelection(delta){
  const buttons=$$(".global-search-result",$("#globalSearchResults"));if(!buttons.length)return;if(globalSearchActiveIndex<0)globalSearchActiveIndex=delta>0?0:buttons.length-1;else globalSearchActiveIndex=(globalSearchActiveIndex+delta+buttons.length)%buttons.length;buttons.forEach((button,index)=>{const selected=index===globalSearchActiveIndex;button.classList.toggle("is-selected",selected);button.setAttribute("aria-selected",String(selected));});$("#globalSearch").setAttribute("aria-activedescendant",buttons[globalSearchActiveIndex].id);buttons[globalSearchActiveIndex].scrollIntoView({block:"nearest"});
}
function initGlobalSearch(){
  const input=$("#globalSearch"),panel=$("#globalSearchPanel"),typeSelect=$("#globalSearchType"),resultsCurrent=()=>!panel.hidden&&globalSearchRenderedQuery===input.value.trim().toLowerCase()&&globalSearchRenderedType===typeSelect.value;
  input.setAttribute("role","combobox");input.setAttribute("aria-autocomplete","list");$("#globalSearchResults").setAttribute("role","listbox");
  input.addEventListener("input",()=>{clearTimeout(globalSearchTimer);globalSearchRun++;globalSearchRenderedQuery="";globalSearchRenderedType="";panel.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");$("#globalSearchResults").replaceChildren();globalSearchTimer=setTimeout(renderGlobalSearch,90);});
  input.addEventListener("focus",()=>{if(!globalSearchFocusSuppressed&&input.value.trim())renderGlobalSearch();});
  typeSelect.addEventListener("change",()=>{clearTimeout(globalSearchTimer);globalSearchRun++;globalSearchRenderedQuery="";globalSearchRenderedType="";globalSearchActiveIndex=-1;panel.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");globalSearchTimer=setTimeout(renderGlobalSearch,0);});
  $("#clearGlobalSearch").onclick=()=>{input.value="";$("#clearGlobalSearch").hidden=true;$("#globalSearchResults").replaceChildren();$("#globalSearchSummary").textContent="";closeGlobalSearch({focus:true});};
  input.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();closeGlobalSearch({focus:true});return;}if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();if(resultsCurrent())moveGlobalSearchSelection(event.key==="ArrowDown"?1:-1);else{clearTimeout(globalSearchTimer);globalSearchTimer=null;renderGlobalSearch();}return;}if(event.key==="Enter"){clearTimeout(globalSearchTimer);globalSearchTimer=null;if(!resultsCurrent()){event.preventDefault();renderGlobalSearch();return;}const selected=$$(".global-search-result",panel)[globalSearchActiveIndex]||$(".global-search-result",panel);if(selected){event.preventDefault();selected.click();}}});
  document.addEventListener("pointerdown",event=>{if(!event.target.closest(".global-search-shell"))closeGlobalSearch();});
  document.addEventListener("keydown",event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"&&!$("#quizPanel").open&&!document.querySelector("dialog[open]")){event.preventDefault();input.focus();input.select();if(input.value.trim())renderGlobalSearch();}});
}
function matchingTerms(){
  const query=$("#termSearch").value.trim().toLowerCase(),category=$("#termCategory").value,termType=$("#termType").value,sourceTag=$("#termSourceTag").value;
  return GLOSSARY_TERMS.map((term,index)=>({term,index,rank:termSearchRank(term,query)})).filter(item=>item.rank<99&&(category==="all"||item.term.category===category)&&(termType==="all"||item.term.termType===termType)&&(sourceTag==="all"||sourceTagsOf(item.term).includes(sourceTag))).sort((a,b)=>a.rank-b.rank||a.index-b.index).map(item=>item.term);
}
function hydrateTermCard(card,term){
  if(card.dataset.detailReady==="true")return;const detailText=$(".term-detail-text",card)||$(".term-detail > p",card);renderStructuredText(detailText,term.detail,{quiet:true,excludeId:term.id});const examNote=$(".term-exam-note",card);examNote.hidden=!term.examNote;if(term.examNote)renderLabeledText(examNote,"考点提示",term.examNote,{quiet:true,excludeId:term.id});
  const relatedBox=$(".term-related",card),relations=visibleRelations(term);relatedBox.hidden=!relations.length;$(".term-related>div",card).replaceChildren(...relations.map(relation=>makeRelationButton(relation,jumpToTerm)));card.dataset.detailReady="true";
}
function renderGlossary({append=false,exactTerm=null}={}){
  const preview=releaseAssets&&!contentLoading.isReady("glossary");
  const restricted=$("#termSearch").value.trim()||["termCategory","termType","termSourceTag"].some(id=>$("#"+id).value!=="all");
  const pending=preview&&!exactTerm&&restricted&&contentLoading.waitFor("glossary");
  if(pending){
    showViewLoadState($("#termList"),"正在载入名词全文…");
    $("#loadMoreTerms").hidden=true;$("#termEmpty").hidden=true;
    return withStudyResource(pending,()=>renderGlossary(),null,()=>{
      if($("#termSearch").value.trim())showViewLoadError("glossary");
    });
  }
  const terms=exactTerm?[exactTerm]:preview?GLOSSARY_TERMS.slice(0,firstPages.glossary):matchingTerms(),visible=terms.slice(0,visibleLimits.glossary),list=$("#termList"),batch=document.createDocumentFragment(),start=append?Math.min(list.children.length,visible.length):0;$("#termVisibleCount").textContent=preview&&!restricted?releaseAssets.metadata.termCount:terms.length;$("#termEmpty").hidden=terms.length>0;
  for(const term of visible.slice(start)){
    const frag=$("#termTemplate").content.cloneNode(true),card=$(".term-card",frag),toggle=$(".term-toggle",card),detail=$(".term-detail",card);
    const detailId=`term-detail-${String(term.id).replace(/[^\w-]/g,"-")}`;card.dataset.termId=term.id;card.classList.add(`term-kind-${term.termType}`);detail.id=detailId;toggle.setAttribute("aria-controls",detailId);$(".term-name",card).textContent=term.name;const typeBadge=$(".term-type-badge",card);typeBadge.textContent=TERM_TYPE_LABELS[term.termType];typeBadge.classList.add(`type-${term.termType}`);$(".term-alias",card).textContent=(term.aliases||[]).length?`又称：${term.aliases.join("、")}`:"";const sourceBadges=$(".term-source-tags",card);sourceBadges.innerHTML=sourceTagBadgesHtml(term);sourceBadges.hidden=!sourceTagsOf(term).length;renderLinkedText($(".term-short",card),term.summary,{quiet:true,excludeId:term.id});toggle.setAttribute("aria-label",`展开：${term.name}`);
    toggle.onclick=()=>{
      const open=detail.hidden;
      return withStudyResource(open&&releaseAssets?.termDetail(term),()=>{
        if(open)hydrateTermCard(card,term);detail.hidden=!open;
        toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",`${open?"收起":"展开"}：${term.name}`);
        $("i",toggle).textContent=open?"收起":"展开";
      },toggle);
    };
    batch.append(frag);
  }
  const firstNew=batch.firstElementChild;if(append)list.append(batch);else list.replaceChildren(batch);const remaining=terms.length-visible.length;finishProgressiveRender({control:$("#loadMoreTerms"),remaining,visible:visible.length,total:terms.length,firstNew,focusSelector:".term-toggle",label:"名词",append});
}
function jumpToTerm(name){
  const target=TERM_INDEX.get(name);if(!target)return;
  const before=$("#termSearch").value;
  return withStudyResource(releaseAssets?.termDetail(target),()=>{
    if(releaseAssets&&(activeView!=="glossary"||$("#termSearch").value!==before))return;
    $("#termSearch").value=target.name;$("#termCategory").value="all";$("#termType").value="all";$("#termSourceTag").value="all";visibleLimits.glossary=PAGE_SIZES.glossary;
    renderGlossary({exactTerm:releaseAssets?target:null});
    const card=$(`.term-card[data-term-id="${target.id}"]`);if(!card)return;const detail=$(".term-detail",card),toggle=$(".term-toggle",card);hydrateTermCard(card,target);detail.hidden=false;toggle.setAttribute("aria-expanded","true");toggle.setAttribute("aria-label",`收起：${target.name}`);$("i",toggle).textContent="收起";card.scrollIntoView({behavior:"smooth",block:"center"});card.classList.add("flash");setTimeout(()=>card.classList.remove("flash"),1300);
  });
}

function openEditor(e){
  const request=++editorRequest;
  return withStudyResource(releaseAssets?.cardDetail(e),()=>{
    if(request===editorRequest)renderEditor(e);
  });
}
function renderEditor(e){
  $("#entryTitle").textContent=e?"编辑卡片":"添加卡片";$("#entrySourceNote").value=e?.source||"";$("#editId").value=e?.id||"";$("#entryType").value=e?.type||"wrong";$("#entrySourceKind").value=e?sourceKindOf(e):"练习题";$("#entryKnowledgeScope").value=e?.type==="knowledge"?knowledgeScopeOf(e):"syllabus";$("#entrySubject").value=e?.subject||Object.keys(SUBJECTS)[0];$("#entryChapter").value=e?.chapter||"";$("#entrySkill").value=e?.skill||"定义辨析";$("#entryPrompt").value=e?.prompt||"";$("#entryAnswer").value=e?.answer||"";$("#entryExamNote").value=e?.examNote||"";$("#entryProcess").value=e?.process||"";$("#entryCause").value=e?.cause||"";$("#entryTags").value=(e?.tags||[]).join(", ");$("#entryRule").value=e?.rule||"";syncEntryKnowledgeScope();$("#entryDialog").showModal();
}
function syncEntryKnowledgeScope(){const isKnowledge=$("#entryType").value==="knowledge";$("#entryKnowledgeScope").disabled=!isKnowledge;$("#entryKnowledgeScopeField").classList.toggle("field-disabled",!isKnowledge);}
function formEntry(){
  const existing=$("#editId").value,id=existing||`MY-${Date.now()}`,old=existing?entries().find(item=>item.id===existing):null,type=$("#entryType").value;
  const item={...(old||{}),id,createdAt:old?addedAtOf(old):today(),type,sourceKind:$("#entrySourceKind").value,source:$("#entrySourceNote").value.trim(),subject:$("#entrySubject").value,chapter:$("#entryChapter").value.trim(),skill:$("#entrySkill").value,prompt:$("#entryPrompt").value.trim(),answer:$("#entryAnswer").value.trim(),examNote:$("#entryExamNote").value.trim(),process:$("#entryProcess").value.trim(),cause:$("#entryCause").value,tags:$("#entryTags").value.split(/[,，]/).map(x=>x.trim()).filter(Boolean),rule:$("#entryRule").value.trim()};
  if(type==="knowledge")item.knowledgeScope=$("#entryKnowledgeScope").value;else delete item.knowledgeScope;
  if(old?.portfolioExample&&item.type==="wrong"&&!item.cause)item.cause=old.cause;
  return item;
}
function saveEntry(e){e.preventDefault();const item=formEntry(),seed=SEED_ENTRIES.some(x=>x.id===item.id),i=state.custom.findIndex(x=>x.id===item.id);if(seed)state.overrides[item.id]=item;else if(i>=0)state.custom[i]=item;else state.custom.push(item);save({entriesChanged:true});$("#entryDialog").close();renderAll();}
function removeEntry(e){if(!confirm(`确认删除“${e.prompt.slice(0,25)}”吗？`))return;const i=state.custom.findIndex(x=>x.id===e.id);if(i>=0)state.custom.splice(i,1);else state.deleted=[...new Set([...(state.deleted||[]),e.id])];delete state.progress[e.id];save({entriesChanged:true});renderAll();}

function appendDemoLink(container,entry){
  const demo=entry.demo;
  if(!demo)return;
  const link=document.createElement("button");
  link.type="button";
  link.textContent=demo.label;
  link.onclick=async()=>{
    if($("#knowledgeDialog").open)$("#knowledgeDialog").close();
    closeQuiz();
    showView(demo.view,{restoreScroll:false});
    await prepareView(demo.view);
    if(activeView!==demo.view)return;
    if(demo.view==="algorithms")window.AlgorithmLabs?.activate(demo.id);
    if(demo.view==="processes")window.MechanismProcesses?.setScene(demo.id);
    window.scrollTo({top:0,behavior:"auto"});
  };
  container.append(link);
}
function startQuiz(){
  const pending=contentLoading?.waitFor("library");
  if(pending)return withStudyResource(pending,startQuiz,$("#startQuiz"));
  applyFilters({resetLimit:false,render:false});quizReturnFocus=document.activeElement;
  const dialog=$("#quizSetup");if(!dialog.open)dialog.showModal();updateQuizPreview();
}
function quizScopeEntries(){
  const scope=$("#quizScope").value;
  if(scope==="current")return filtered;
  const all=entries();
  return scope==="all"?all:all.filter(entry=>entry.subject===scope);
}
function selectedQuizQueue(pool=quizScopeEntries()){
  return StudyReview.buildQueue(pool,state.progress,{date:today(),mode:$("#quizMode").value,limit:$("#quizLimit").value,newLimit:$("#quizNewLimit").value});
}
function updateQuizPreview(){
  const pool=quizScopeEntries(),queue=selectedQuizQueue(pool);
  const newCount=queue.filter(e=>pstate(e.id).level==null).length;
  $("#quizPreview").textContent=`本轮 ${queue.length} 张（已学 ${queue.length-newCount} 张，未学 ${newCount} 张）。所选范围共 ${pool.length} 张。`;
  $("#beginQuiz").disabled=!queue.length;
  $("#quizNewLimit").disabled=$("#quizMode").value!=="due-new";
}
function beginQuiz(){
  quizQueue=selectedQuizQueue();if(!quizQueue.length)return;
  quizIndex=0;quizRated=0;quizSkipped=0;quizBusy=false;$("#quizSetup").close();
  const dialog=$("#quizPanel");if(!dialog.open)dialog.showModal();renderQuiz();
}
function closeQuiz(){const dialog=$("#quizPanel");if(dialog.open)dialog.close();}
function renderQuiz(){
  const e=quizQueue[quizIndex],answer=$("#quizAnswer");quizRevealed=false;
  $("#quizComplete").hidden=true;$("#quizQuestion").hidden=false;
  $("#quizProgress").textContent="第 "+(quizIndex+1)+" / "+quizQueue.length+" 题";
  $("#quizMeta").textContent=e.subject+" · "+e.chapter+" · "+e.skill;
  renderStructuredText($("#quizPrompt"),e.prompt,{question:true});answer.hidden=true;
  if(releaseAssets)answer.replaceChildren();else renderQuizAnswer(e);
  $("#revealAnswer").hidden=false;$("#gradeArea").hidden=true;$("#nextQuiz").hidden=true;
  requestAnimationFrame(()=>$("#revealAnswer").focus());
}
function renderQuizAnswer(e){
  const answer=$("#quizAnswer");
  // 复用卡片的全部答案结构，避免图、纠错说明在复习中丢失。
  const frag=$("#cardTemplate").content.cloneNode(true),card=$(".study-card",frag);hydrateCardAnswer(card,e);
  const body=$(".answer",card);answer.replaceChildren(...body.childNodes);
  if(e.type==="wrong"&&e.cause){const cause=document.createElement("div");cause.className="wrong-cause";renderLabeledText(cause,causeLabel(e),e.cause);answer.insertBefore(cause,$(".rule",answer));}
  appendDemoLink(answer,e);
}
function revealQuiz(){
  if(quizBusy||quizIndex>=quizQueue.length||quizRevealed)return;
  const queue=quizQueue,index=quizIndex,entry=queue[index];
  return withStudyResource(releaseAssets?.cardDetail(entry),()=>{
    if(quizQueue!==queue||quizIndex!==index||(releaseAssets&&!$("#quizPanel").open))return;
    if(releaseAssets)renderQuizAnswer(entry);
    quizRevealed=true;
    $("#quizAnswer").hidden=false;$("#revealAnswer").hidden=true;$("#gradeArea").hidden=false;$("#nextQuiz").hidden=false;
    requestAnimationFrame(()=>$("#gradeArea button").focus());
  },$("#revealAnswer"));
}
function nextQuiz(level=null){
  if(quizBusy||!quizRevealed||quizIndex>=quizQueue.length)return;
  // 防止双击把第二次点击落到下一张题上；新题也必须再次揭示。
  quizBusy=true;
  if(level==null)quizSkipped++;else{rate(quizQueue[quizIndex].id,level);quizRated++;}
  quizIndex++;
  if(quizIndex<quizQueue.length)renderQuiz();
  else{
    quizRevealed=false;$("#quizQuestion").hidden=true;$("#gradeArea").hidden=true;$("#nextQuiz").hidden=true;$("#revealAnswer").hidden=true;
    $("#quizProgress").textContent="本轮复习完成";$("#quizComplete").hidden=false;
    $("#quizSummary").textContent="本轮共 "+quizQueue.length+" 张：已评级 "+quizRated+" 张，未评级 "+quizSkipped+" 张。未评级卡片的复习日期保持不变。";
    $("#finishQuiz").focus();
  }
  quizBusy=false;
}

function exportData(){const payload={app:"408-study-portfolio",version:3,exportedAt:new Date().toISOString(),state};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`408作品集_学习进度_${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
async function importData(file){try{const raw=JSON.parse(await file.text());if(raw?.app!=="408-study-portfolio"||!raw.state||typeof raw.state!=="object"||Array.isArray(raw.state))throw Error();const incoming=raw.state;state=normalizeState(incoming);entryCache=null;save();renderAll();notify("导入成功，当前进度已更新。");}catch{alert("无法导入：请使用本作品集导出的进度文件。");}}

function debounce(callback,delay=140){let timer;return (...args)=>{clearTimeout(timer);timer=setTimeout(()=>callback(...args),delay);};}
function expandMindBranch(details){details.open=true;details.__ensureMindChildren?.();$$(":scope > .mind-children > details",details).forEach(expandMindBranch);}

initOptions();initGlossary();initGlobalSearch();const initialQuery=new URLSearchParams(location.search);let initialView=initialQuery.get("view")||(initialQuery.has("scene")?"hardware":"");
if(!initialView)try{initialView=sessionStorage.getItem(VIEW_STORE);}catch{}
initialView=initialView||"library";filtered=entries();showView(initialView,{restoreScroll:false,force:true});

$$('.tab').forEach(button=>button.onclick=()=>showView(button.dataset.view));
$(".tabs").addEventListener("keydown",event=>{const tabs=$$(".tab"),current=tabs.indexOf(document.activeElement);if(current<0)return;let next=current;if(event.key==="ArrowRight")next=(current+1)%tabs.length;else if(event.key==="ArrowLeft")next=(current-1+tabs.length)%tabs.length;else if(event.key==="Home")next=0;else if(event.key==="End")next=tabs.length-1;else return;event.preventDefault();tabs[next].focus();showView(tabs[next].dataset.view);});
const applyFiltersSoon=debounce(()=>applyFilters({resetLimit:true}));["search","typeFilter","sourceKindFilter","sourceTagFilter","subjectFilter","skillFilter","levelFilter","dueFilter","sortOrder"].forEach(id=>$("#"+id).addEventListener("input",applyFiltersSoon));
$("#loadMoreCards").onclick=()=>{visibleLimits.library+=PAGE_SIZES.library;renderCards({append:true});renderStats();};
$("#addEntry").onclick=()=>openEditor();$$('[data-close]').forEach(b=>b.onclick=()=>$("#entryDialog").close());$("#entryForm").addEventListener("submit",saveEntry);
$("#entryType").addEventListener("change",syncEntryKnowledgeScope);
$("#startQuiz").onclick=startQuiz;$("#closeQuiz").onclick=closeQuiz;$("#finishQuiz").onclick=closeQuiz;
$("#cancelQuizSetup").onclick=()=>$("#quizSetup").close();$("#beginQuiz").onclick=beginQuiz;
["quizScope","quizMode","quizLimit","quizNewLimit"].forEach(id=>$("#"+id).addEventListener("input",updateQuizPreview));
$("#quizPanel").addEventListener("close",()=>{quizRevealed=false;const target=quizReturnFocus;quizReturnFocus=null;if(target?.isConnected&&!target.hidden)requestAnimationFrame(()=>target.focus({preventScroll:true}));});
$("#revealAnswer").onclick=revealQuiz;$("#nextQuiz").onclick=()=>nextQuiz();
$$('#gradeArea button').forEach(b=>b.onclick=()=>nextQuiz(+b.dataset.level));
$("#exportData").onclick=exportData;$("#importData").onclick=()=>$("#importFile").click();$("#importFile").onchange=e=>{if(e.target.files[0])importData(e.target.files[0]);e.target.value="";};
const renderGlossarySoon=debounce(()=>{visibleLimits.glossary=PAGE_SIZES.glossary;renderGlossary();});$("#termSearch").addEventListener("input",renderGlossarySoon);$("#termCategory").addEventListener("input",renderGlossarySoon);$("#termType").addEventListener("input",renderGlossarySoon);$("#termSourceTag").addEventListener("input",renderGlossarySoon);$("#loadMoreTerms").onclick=()=>{visibleLimits.glossary+=PAGE_SIZES.glossary;renderGlossary({append:true});};$("#collapseTerms").onclick=()=>{$$(".term-card").forEach(card=>{const detail=$(".term-detail",card),toggle=$(".term-toggle",card),name=$(".term-name",card)?.textContent||"名词";detail.hidden=true;toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label",`展开：${name}`);$("i",toggle).textContent="展开";});};
$("#closeTermDialog").onclick=()=>$("#termDialog").close();$("#termBack").onclick=()=>{termRequest++;const previous=termHistory.pop();if(previous)renderTermDialog(previous);};$("#termDialog").addEventListener("close",()=>{termRequest++;termHistory=[];currentModalTerm=null;});
$("#expandMindMap").onclick=()=>{const root=$("#mindMap>details");if(root)expandMindBranch(root);};$("#collapseMindMap").onclick=()=>{$$('#mindMap details').forEach(item=>item.open=false);const root=$("#mindMap>details");if(root)root.open=true;};
const refreshMapView=()=>{if(contentLoading?.isReady("map")===false||typeof MIND_MAP_OUTLINES==="undefined"||typeof PITFALL_ENTRIES==="undefined"){initializedViews.delete("map");prepareView("map");}else renderMap();};$("#mindKnowledgeScope").addEventListener("change",refreshMapView);$("#mindContentScope").addEventListener("change",refreshMapView);$("#mindSubjectSelect").addEventListener("change",refreshMapView);["mindShowSyllabus","mindShowSupplementary","mindShowPitfalls","mindShowTang"].forEach(id=>$("#"+id).addEventListener("change",refreshMapView));
const renderPitfallsSoon=debounce(()=>{visibleLimits.pitfalls=PAGE_SIZES.pitfalls;if(contentLoading?.isReady("pitfalls")===false||!resourceGroupLoaded("pitfalls")){initializedViews.delete("pitfalls");prepareView("pitfalls");}else renderPitfalls();});$("#pitfallSearch").addEventListener("input",renderPitfallsSoon);$("#pitfallSubject").addEventListener("input",()=>{if(resourceGroupLoaded("pitfalls"))syncPitfallChapters();renderPitfallsSoon();});$("#pitfallChapter").addEventListener("input",renderPitfallsSoon);$("#loadMorePitfalls").onclick=()=>{visibleLimits.pitfalls+=PAGE_SIZES.pitfalls;renderPitfalls({append:true});};
$("#closeKnowledgeDialog").onclick=()=>$("#knowledgeDialog").close();$("#knowledgeDialog").addEventListener("close",()=>{knowledgeRequest++;});
document.addEventListener("keydown",event=>{if(!$("#quizPanel").open||!$("#quizPanel").contains(event.target)||event.target.closest("input, textarea, select, [contenteditable='true']"))return;if(event.key===" "&&!event.target.closest("button")){event.preventDefault();if(!$("#revealAnswer").hidden)$("#revealAnswer").click();}if(["1","2","3","4"].includes(event.key)&&!$("#gradeArea").hidden){event.preventDefault();$("#gradeArea button[data-level='"+(+event.key-1)+"']").click();}});
if(contentLoading&&typeof window.studyDeskReady==="function"){
  const loadCardCatalogue=async()=>{
    await releaseAssets.loadCatalogue("cards");
    entryCache=null;
  };
  window.studyDeskReady(()=>contentLoading.start({
    glossary:async()=>{
      await loadReleaseTerms();
      refreshTermLinks();
    },
    library:async()=>{
      await loadCardCatalogue();
      if(activeView==="library"&&!$("#search").value.trim()){
        applyFilters({resetLimit:false,render:false});
        const cards=$$("#cardList .study-card");
        renderCards({append:cards.every((card,index)=>card.dataset.id===filtered[index]?.id)});
        renderStats();
      }else{
        initializedViews.delete("library");
      }
      await releaseAssets.loadAllCards();
    },
    map:()=>Promise.all([loadCardCatalogue(),ensureResourceGroups("outlines","pitfalls")]),
    pitfalls:()=>ensureResourceGroup("pitfalls"),
    hardware:async()=>{await ensureResourceGroup("hardware");await releaseAssets.loadAllHardware();},
    processes:()=>ensureResourceGroup("processes"),
    algorithms:()=>ensureResourceGroup("algorithms")
  },section=>{
    if(section==="glossary"){
      if(activeView==="glossary"&&!$("#termSearch").value.trim())renderGlossary({append:true});
      else initializedViews.delete("glossary");
    }else if(activeView===section)prepareView(section);
  }));
}
