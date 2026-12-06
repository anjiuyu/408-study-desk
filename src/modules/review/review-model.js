(function(root){
  "use strict";
  const intervals=[1,3,7,14];
  function isDue(progress,date){return progress?.level!=null&&typeof progress.next==="string"&&progress.next<=date;}
  function shiftDate(date,days){const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
  function schedule(old={},level,date){
    if(!Number.isInteger(level)||level<0||level>3)throw new Error("无效评级");
    const sameDay=old.last===date;
    // 同日更改从当日首次评级前的状态重新计算，不制造连续成功。
    const base=sameDay?(old.dailyBase||{reviews:Math.max(0,(old.reviews||1)-1)}):old;
    const streak=level===3?(base.level===3?(base.streak||1)+1:1):0;
    return {...old,level,reviews:(base.reviews||0)+1,last:date,next:shiftDate(date,streak>=2?30:intervals[level]),streak,
      dailyBase:{level:base.level??null,reviews:base.reviews||0,last:base.last||null,streak:base.streak||0}};
  }
  function buildQueue(items,progress,{date,mode="due-new",limit=20,newLimit=5}={}){
    const size=Math.max(1,Math.min(100,Math.floor(Number(limit)||20)));
    const freshLimit=Math.max(0,Math.min(size,Math.floor(Number(newLimit)||0)));
    const compare=(a,b)=>(progress[a.id]?.next||"").localeCompare(progress[b.id]?.next||"")||
      (progress[a.id]?.level??0)-(progress[b.id]?.level??0)||a.id.localeCompare(b.id,"zh-CN");
    const due=items.filter(e=>isDue(progress[e.id],date)).sort(compare);
    const fresh=items.filter(e=>progress[e.id]?.level==null);
    if(mode==="due")return due.slice(0,size);
    if(mode==="new")return fresh.slice(0,size);
    if(mode==="all")return items.slice(0,size);
    const picked=due.slice(0,size);
    return picked.concat(fresh.slice(0,Math.min(freshLimit,size-picked.length)));
  }
  function allowTerm(text,start,surface){
    const before=text.slice(0,start),after=text.slice(start+surface.length);
    if(/^[A-Za-z0-9_]+$/.test(surface)&&(/[A-Za-z0-9_]$/.test(before)||/^[A-Za-z0-9_]/.test(after)))return false;
    if(surface.length!==1||!/[\u3400-\u9fff]/.test(surface))return true;
    if(surface==="位"&&/\d\s*$/.test(before))return true;
    if(surface==="包"&&/(?:IP|TCP|UDP|ICMP)\s*$/i.test(before)&&!/^[括含]/.test(after))return true;
    if(surface==="区"&&/DNS\s*$/i.test(before)&&!/^[别分]/.test(after))return true;
    // 单字作为独立词时仍可链接，普通句内的单字不作全局猜测。
    return !/[\p{L}\p{N}]$/u.test(before)&&!/^[\p{L}\p{N}]/u.test(after);
  }
  const api={isDue,shiftDate,schedule,buildQueue,allowTerm};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.StudyReview=api;
})(typeof globalThis!=="undefined"?globalThis:this);
