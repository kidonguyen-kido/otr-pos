'use strict';
const VERSION='v1.2.4';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const money=v=>nf.format(Number(v));
// Peso có xu: làm tròn 2 số lẻ sau mỗi phép tính, giống php_ trong script.
const php=v=>Math.round(v*100)/100;
const vn=s=>s.split('-').reverse().join('/');
const uuid=()=>crypto.randomUUID();
const cash='Cash',bank='Bank transfer',methods=[cash,bank],types=['Dine in','Takeout'];
const labels=['Sales','Receipts','Menu','Cash flow','Reports'];
const paths=[
'M3 9l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M5 12v9h14v-9M10 21v-6h4v6',
'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6',
'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
'M3 7h16v13H3zM3 7V5l14-2v4M20 12h-6v4h6z',
'M4 20V10h3v10zM11 20V4h3v16zM18 20v-7h3v7z',
'M4 6h5m4 0h7M4 18h10m4 0h2M4 12h1m4 0h11M9 4v4h4V4zM5 10v4h4v-4zM14 16v4h4v-4z',
'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
'M3 6h17l-2 10H6L3 3H1M8 20h1m7 0h1',
'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 10h6M12 7v6',
'M14 5H5v15h15v-9M11 12l7-7 2 2-7 7-3 1z',
'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2'];
const icon=i=>'<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[i]+'"/></svg>';
const btn=(action,text,cls='',value='')=>`<button type="button" class="${cls}" data-act="${action}" data-val="${esc(value)}">${text}</button>`;
const field=(id,label,v='',attrs='')=>`<label>${label}<input id="${id}" value="${esc(v)}" ${attrs}></label>`;
const select=(id,label,values,v)=>`<label>${label}<select id="${id}">${values.map(a=>`<option ${v===a?'selected':''}>${esc(a)}</option>`).join('')}</select></label>`;
const amountField=(id,l,v='')=>field(id,l,v,'inputmode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" maxlength="12" autocomplete="off" required');
const tick=(id,label,on=false)=>`<label class="tick"><input type="checkbox" id="${id}" ${on?'checked':''}>${label}</label>`;
const val=id=>$(id).value.trim();
const number=id=>/^\d+([.]\d{1,2})?$/.test(val(id))?Number(val(id)):NaN;
const pair=(a,b,cls='')=>`<div class="pair ${cls}"><span>${a}</span><b>${b}</b></div>`;
const empty=t=>'<p class="empty">'+t+'</p>';
const search=label=>`<div class="search">${icon(6)}<input id="search" type="search" placeholder="${label}" aria-label="${label}" autocomplete="off"></div>`;
const sheetLink=()=>`<a class="button" href="${esc(state.url)}" target="_blank" rel="noopener">Open Google Sheets ↗</a>`;
const skeleton=n=>'<div class="sk"><i></i><i></i><i></i><i></i></div>'.repeat(n);
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

/* ---------- Lưu trên máy ---------- */
const PRE='otr105.';
function load(k){try{return JSON.parse(localStorage.getItem(PRE+k))}catch{return null}}
function store(k,v){try{if(v==null)localStorage.removeItem(PRE+k);else localStorage.setItem(PRE+k,JSON.stringify(v));return true}catch{return false}}
const blank=()=>({id:uuid(),items:[],type:types[0],discount:0,table:'',note:'',customer:''});
let auth=load('auth'),state=null,cart=blank(),attempt=null,draftKey='draft';
let tab=0,selling=false,category='',pin='',busy=false,orders=[],period='day',report=null,receipt=null;
let nav=0,cache={},timer,expire,offline=false,loading=0;
function persist(){if(!store(draftKey,{cart,attempt}))notice('This device could not save the cart. Keep the app open until the order is done.')}

/* ---------- Máy chủ ---------- */
// Quầy có nhiều máy cùng ghi: script báo bận thì đợi một chút rồi gửi lại, giống bản web.
async function rpc(fn,...args){
  for(let i=0;;i++){
    try{return await call(fn,...args)}
    catch(e){
      if(!/OTR_QUEUE_WAIT|OTR_READ_AGAIN/.test(e.message))throw e;
      if(i>=3)throw Error('The register is still syncing. Please try again.');
      await new Promise(done=>setTimeout(done,300*2**i+Math.random()*450));
    }
  }
}
async function call(fn,...args){
  if(!API_URL)throw Error('The app is not connected to the register yet.');
  const stop=new AbortController(),wait=setTimeout(()=>stop.abort(),50000);
  let answer;
  try{
    // text/plain để trình duyệt không gửi yêu cầu OPTIONS mà Apps Script không trả lời.
    const res=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn,args}),credentials:'omit',cache:'no-store',signal:stop.signal});
    answer=JSON.parse(await res.text());
  }catch(e){
    offline=!navigator.onLine;
    const err=Error(offline?'This device is offline.':stop.signal.aborted?'No response yet. Please try again.':'Could not reach the register. Please try again.');err.network=true;throw err;
  }finally{clearTimeout(wait)}
  offline=false;
  if(!answer.ok)throw Error(answer.error);
  return answer.result;
}
const api=(action,data={})=>auth?rpc('api',auth.token,action,data):Promise.reject(Error('SESSION: Please unlock again.'));
const plain=e=>(e.message||String(e)).replace(/^.*?Error: /,'');
const expired=e=>plain(e).includes('SESSION:');
function fail(e){
  const msg=plain(e);
  if(expired(e)){lockLocal(msg.replace(/^.*SESSION: */,''));return}
  if($('lock').hidden||$('modal').open)notice(msg);else{$('pinError').textContent=msg;pin='';dots()}
}
function run(fn,b){
  if(busy)return;
  let r;try{r=fn()}catch(e){fail(e);return}
  if(!r||!r.then)return;
  setBusy(true,b);$('toast').hidden=true;
  return r.catch(fail).finally(()=>setBusy(false,b));
}
function setBusy(on,b){
  busy=on;$('shell').inert=on;$('content').inert=on;
  if(b&&b.dataset.act!=='key')b.classList.toggle('working',on);
}
function track(on){loading+=on?1:-1;$('progress').hidden=!loading}

/* ---------- Thông báo và hộp thoại ---------- */
// Dấu đầu dòng: tích khi xong việc, vòng xoay khi đang chờ (câu kết thúc bằng …), chấm than cho phần còn lại.
const marks={ok:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg>',info:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v8M12 18.4v.1"/></svg>'};
function notice(msg,action,ok){
  const box=$('toast'),top=$('confirm').open?$('confirm'):$('modal').open?$('modal'):document.body;
  top.append(box);box.hidden=true;
  const wait=/…$/.test(msg),text=document.createElement('span');text.textContent=msg;box.innerHTML='<span class="mk '+(wait?'go':'')+'">'+(wait?'':marks[ok?'ok':'info'])+'</span>';box.append(text);
  if(action){const b=document.createElement('button');b.type='button';b.textContent=action.text;b.onclick=action.run;box.append(b)}
  void box.offsetWidth;box.hidden=false;clearTimeout(timer);if(!action)timer=setTimeout(()=>box.hidden=true,5000);
  dropIn(box,text,top);
}
// Ở trang chính, thông báo rơi ra từ viền đầu trang rồi mở rộng. Trong hộp thoại thì hiện ở mép trên như trước.
function dropIn(box,text,top){
  const edge=top===document.body&&!$('shell').hidden?document.querySelector('header').getBoundingClientRect().bottom:0;
  box.classList.toggle('drop',edge>0);if(!(edge>0))return;
  box.style.setProperty('--drop',Math.round(edge+14)+'px');if(calm.matches)return;
  const dot='inset(0 calc(50% - 23px) round 24px)';
  box.animate([{transform:'translate(-50%,-58px)',clipPath:dot},{transform:'translate(-50%,6px)',clipPath:dot,offset:.45},{transform:'translate(-50%,0)',clipPath:'inset(0 0% round 24px)'}],{duration:520,easing:'cubic-bezier(.3,1.2,.4,1)'});
  text.animate([{opacity:0},{opacity:0,offset:.55},{opacity:1}],{duration:560});
}
function dialog(title,body,save,submit){
  receipt=big=null;
  if($('modal').contains($('toast')))document.body.append($('toast'));
  $('content').innerHTML=`<div class="row"><h2 class="grow">${title}</h2>${btn('close','×','close plain')}</div>`+
    (submit?`<form>${body}<button class="primary full">${save}</button></form>`:body);
  if(submit)$('content').querySelector('form').onsubmit=e=>{e.preventDefault();run(submit,$('content').querySelector('form>.primary'))};
  $('content').querySelector('.close').setAttribute('aria-label','Close');
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
}
function closeBox(){
  delete spots.modal;delete spots.theme;
  receipt=big=null;if($('modal').contains($('toast')))document.body.append($('toast'));
  if($('modal').open)$('modal').close();$('content').innerHTML='';
}
function ask(text,yes='OK',danger=false){
  const spinning=document.querySelector('.working');spinning?.classList.remove('working');
  return new Promise(done=>{
    const d=$('confirm');
    $('confirmBody').innerHTML='<p>'+esc(text).replace(/\n/g,'<br>')+'</p><div class="row"><button type="button" class="grow">No</button><button type="button" class="primary grow">'+esc(yes)+'</button></div>';
    const [no,ok]=d.querySelectorAll('button');
    const end=v=>{d.oncancel=null;if(d.open)d.close();if(v)spinning?.classList.add('working');done(v)};
    no.onclick=()=>end(false);ok.onclick=()=>end(true);d.oncancel=e=>{e.preventDefault();end(false)};
    d.showModal();(danger?no:ok).focus();
  });
}

/* ---------- Mở lại app là thấy ngay ---------- */
// Lúc app xuống nền thì cất danh sách đang có, chỉ trong phiên này. Khóa quầy là xóa. Số liệu luôn được tải lại ngay sau khi hiện.
function saveViews(){
  if(!state||!auth)return;
  const v={day:state.today};for(const k of ['orders','ledger','report.day'])if(cache[k])v[k]=cache[k];
  const text=JSON.stringify(v);store('views',text.length<400000?v:null);
}
function loadViews(){
  const v=load('views');if(!v||v.day!==state.today)return {};
  delete v.day;if(v.orders)Object.defineProperty(v.orders,'loaded',{value:0,configurable:true});return v;
}
addEventListener('pagehide',saveViews);document.addEventListener('visibilitychange',()=>{if(document.hidden)saveViews()});

/* ---------- Khóa và ca ---------- */
function dots(){$('dots').innerHTML=Array.from({length:6},(_,i)=>'<i class="'+(i<pin.length?'on':'')+'"></i>').join('')}
function lockHint(){const n=queue().length;$('lockHint').textContent=n?n+(n>1?' orders are':' order is')+' waiting to send. Unlock to continue.':'Enter your six-digit PIN'}
function lockLocal(message=''){
  clearTimeout(expire);clearTimeout(retryTimer);nav++;closeBox();cl=null;if($('confirm').open)$('confirm').close();
  auth=null;store('auth',null);state=null;report=null;cache={};orders=[];todayOrders=null;peek='';reportDay='';store('views',null);board=null;store('board',null);selling=false;pin='';
  $('page').innerHTML=$('printer').innerHTML='';$('pinError').textContent=message;
  dots();lockHint();$('lock').classList.remove('leaving');$('lock').hidden=false;$('shell').hidden=true;$('toast').hidden=true;
}
function press(k){
  $('pinError').textContent='';$('dots').classList.remove('wrong');
  pin=k==='del'?pin.slice(0,-1):(pin+k).slice(0,6);dots();
  if(pin.length===6)return enterShift();
}
async function enterShift(){
  const code=pin;$('dots').classList.add('wait');
  try{
    const opened=await rpc('openCounter',code);
    auth=opened.session;auth.offset=auth.now-Date.now();store('auth',auth);
    await start(opened.data,false);
  }catch(e){$('dots').classList.add('wrong');navigator.vibrate?.(80);throw e}
  finally{pin='';$('dots').classList.remove('wait');dots()}
}
function start(data,cached){
  state=data;state.prior=null;state.priorTime=0;
  if(cached){cache=loadViews();board=load('board');if(board?.day!==state.today)board=null}else{store('state',data);store('views',null);board=null}
  draftKey='draft.'+state.url;
  const saved=load(draftKey);cart=saved?.cart||blank();attempt=saved?.attempt||null;
  $('shop').textContent=state.settings.name;$('shell').hidden=false;paintShut();
  if(cached)$('lock').hidden=true;
  else{$('lock').classList.add('leaving');setTimeout(()=>{if(state)$('lock').hidden=true},500)}
  clearTimeout(expire);expire=setTimeout(checkExpiry,Math.max(0,auth.expires-Date.now()-auth.offset));
  syncPill();go(0);
  if(cached)refreshState();else warm();
  flush();tell(3000);
}
// Mở app là thấy ngay dữ liệu đã lưu, rồi kiểm tra lại với máy chủ ở nền.
async function refreshState(){
  const active=state;track(true);
  try{
    const fresh=await api('init');if(state!==active)return;
    const was=JSON.stringify(state.closed||null);Object.assign(state,fresh);store('state',fresh);
    if(was!==JSON.stringify(state.closed||null)){paintShut();if(!busy&&!$('modal').open)go(tab)}$('shop').textContent=state.settings.name;
    if(selling||tab===2){filters();products();if(selling)drawCart()}
    warm();
  }catch(e){if(state===active&&expired(e))fail(e);else if(state===active)notice('Using the menu saved on this device. '+plain(e))}
  finally{track(false);syncPill()}
}
async function warm(){
  const active=state;
  try{const v=await api('orderPage',{prior:false,q:'',day:'',page:0});if(state===active){cache.orders=stamp(v);notePrior(v.prior);state.today=v.today;today()}}
  catch(e){if(state===active&&expired(e))fail(e)}
}
function checkExpiry(){if(auth&&Date.now()+auth.offset>=auth.expires){if(busy)expire=setTimeout(checkExpiry,250);else lockLocal('Session ended. Please enter the PIN again.')}}
/* Chốt ca: rà soát, đếm tiền, nhập PIN rồi ra phiếu. */
let cl=null;
async function closing(){
  if(queue().length){await flush();if(queue().length)throw Error(queue().length+' order(s) not saved yet. Finish them before closing the shift.')}
  if(attempt)throw Error('The cart has a transaction with unknown status. Check it before closing the shift.');
  cl={p:await api('closeInfo'),cash:'',open:'',why:''};closeCheck();
}
const steps=i=>'<div class="steps" role="img" aria-label="Step '+i+'/3">'+[1,2,3].map(k=>'<i class="'+(k<=i?'on':'')+'"></i>').join('')+'</div>';
const billCount=n=>n+(n===1?' receipt':' receipts');
function closeCheck(changed){
  const r=cl.p.review,sum=(a,f)=>php(a.reduce((s,o)=>s+f(o),0));
  const list=(title,a,f,tone)=>'<article class="chk"><div class="row"><b class="grow">'+title+'</b><span class="badge '+(a.length?tone:'good')+'">'+(a.length?billCount(a.length)+' · '+money(sum(a,f)):'None')+'</span></div>'+
    a.slice(0,8).map(o=>'<div class="pair"><span>#'+esc(o.no)+(o.customer?' · '+esc(o.customer):'')+'<small>'+esc(o.time.slice(0,5))+'</small></span><b>'+money(f(o))+'</b></div>').join('')+(a.length>8?'<small>And '+billCount(a.length-8)+' more</small>':'')+'</article>';
  dialog('Check before closing',steps(1)+(changed?'<p class="bad">The figures just changed. Check again.</p>':'')+list('Not paid yet',r.unpaid,o=>o.total,'bad')+list('Refunded',r.refunded,o=>o.total,'')+list('Discounts of 20% or more',r.cut,o=>o.discount,'')+
    (r.prior.count?'<small>From previous days: '+billCount(r.prior.count)+' unpaid · '+money(r.prior.amount)+'</small>':'')+'<div class="row">'+(r.unpaid.length?btn('goUnpaid','Collect first','grow'):'')+btn('closeCount','Continue','primary grow')+'</div>');
}
function closeCount(){
  const b=cl.p.balances,amt=(id,l,v)=>amountField(id,l,v);
  dialog('Count the closing cash',steps(2)+'<article><h3>Cash drawer</h3>'+(b[0]===null?amt('open0','Opening, not entered in Reports yet (₱)',cl.open).replace(' required',''):pair('Opening',money(b[0])))+
    pair('In and out this shift',(b[4]>0?'+':'')+money(b[4]))+'<div id="need"></div>'+amt('counted','Cash counted (₱)',cl.cash)+'<div id="gap" aria-live="polite"></div></article>'+
    '<div id="gapWhy" hidden>'+field('why','Reason for the difference',cl.why,'maxlength="150" placeholder="For example: wrong change given"')+'</div>','Continue',()=>{paint();closePin()});
  const read=id=>val(id)===''?null:number(id);
  function paint(){
    cl.cash=val('counted');cl.why=val('why');if($('open0'))cl.open=val('open0');
    const o=$('open0')?read('open0'):b[0],v=read('counted'),need=o===null||isNaN(o)?null:php(o+b[4]),d=need===null||v===null||isNaN(v)?null:php(v-need);
    $('need').innerHTML=pair('Expected',need===null?'—':money(need),'total');
    $('gap').innerHTML=d===null?'':'<div class="gap '+(d?d<0?'less':'more':'same')+'"><span>'+(d?d<0?'Short':'Over':'No difference')+'</span><strong>'+(d?money(Math.abs(d)):'Matches')+'</strong></div>';
    cl.gap=d||0;$('gapWhy').hidden=!d;$('why').required=!!d;
  }
  $('content').querySelector('form').oninput=paint;paint();$('counted').focus({preventScroll:true});
}
function closePin(){
  const p=cl.p,b=p.balances,[,,,refund,expense,cashNet,bankNet]=p.totals,amount=v=>v===''?null:Number(v);
  dialog('Close shift',steps(3)+'<small>'+esc(p.period)+'</small><article>'+pair('Paid receipts',String(p.dayCount))+pair('Total sales',money(php(p.posRevenue+p.dayOutside)),'total')+pair('Refunds',money(refund))+pair('Expenses',money(expense))+pair('Net cash',money(cashNet))+pair('Net transfers',money(bankNet))+pair('Outstanding',money(p.totals[8]))+
    pair('Cash counted',money(cl.cash),'total')+(cl.gap?pair('Difference',(cl.gap>0?'+':'−')+money(Math.abs(cl.gap)),'bad')+'<small>'+esc(cl.why)+'</small>':'')+'</article>'+btn('closeCount','‹ Count again','plain')+pinField('shiftPin','Enter PIN to close the shift and lock'),'Close and lock',async()=>{
    const code=val('shiftPin');$('shiftPin').value='';
    const r=await rpc('closeShift',auth.token,code,p.totals,{cash:amount(cl.cash),bank:null,openCash:b[0]===null?amount(cl.open):null,openBank:null,why:cl.gap?cl.why:''});
    if(r.changed){cl.p=r.changed;return closeCheck(true)}
    // Khóa quầy trước rồi mới hiện phiếu, để phiếu còn mở thì cũng không ai bán thêm được.
    const shop=state.settings.name;lockLocal('Shift closed at '+r.time+' · '+billCount(r.count));
    showSlips({day:r.day,prev:'',next:'',slips:[{lines:r.lines}]},shop,true);
  });$('shiftPin').focus();
}

/* ---------- Phiếu chốt ca ---------- */
// Máy chủ trả từng dòng [nhãn, giá trị]. Kẻ một vạch trước mỗi nhóm.
const slipBreaks=new Set(['Paid receipts','Opening cash','Opening bank balance','Closed before at','Auto check']),slipLong=new Set(['To check','Reason','Closed before at']);
const slipPaper=(v,shop)=>'<section class="paper slip w'+(state?.settings.width==='58'?58:80)+'"><h2>'+esc(shop)+'</h2><b>SHIFT CLOSING SLIP</b><hr>'+v.lines.map(([a,b],i)=>(i&&(slipBreaks.has(a)||/^Counted cash|Closing bank balance$/.test(a)&&!v.lines.slice(0,i).some(l=>l[0]===(/^Counted/.test(a)?'Opening cash':'Opening bank balance')))?'<hr>':'')+(slipLong.has(a)?'<div class="left">'+esc(a)+' · '+esc(b)+'</div>':pair(esc(a),esc(b)))).join('')+'<hr><div>Closed by</div><br><br></section>';
function showSlips(r,shop=state.settings.name,fresh=false){
  const paper=r.slips.map(v=>slipPaper(v,shop)).join('');
  dialog('Closing slip',(fresh?'<div class="done"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25"/><path d="M15 27l8 8 15-17"/></svg><b>Shift closed, slip saved</b></div>':
    '<div class="row daypick"><button type="button" data-act="slip" data-val="'+r.prev+'" aria-label="Previous slip" '+(r.prev?'':'disabled')+'>‹</button><b class="grow">'+(r.day?vn(r.day):'')+'</b><button type="button" data-act="slip" data-val="'+r.next+'" aria-label="Next slip" '+(r.next?'':'disabled')+'>›</button></div>')+
    (r.slips.some(v=>v.auto)?'<p class="muted">This shift closed by itself at 2 AM. The figures were calculated and checked automatically, the cash was not counted.</p>':r.slips.some(v=>v.made)?'<p class="muted">This shift was closed before the app had slips, so this one is rebuilt from Google Sheets.</p>':'')+
    (paper||empty('No closing slip for this day.'))+'<div class="row">'+btn('close','Done','grow')+(paper?btn('print','Print','primary grow'):'')+'</div>');
  $('printer').innerHTML=paper;
}

/* ---------- Quầy đã đóng ---------- */
// Chốt ca xong, đăng nhập lại trong cùng ngày bán hàng chỉ để xem. Máy chủ cũng chặn mọi thao tác ghi, ở đây chỉ ẩn nút cho gọn.
// Trước giờ mở (máy chủ quyết định) vẫn mở sớm được, nhưng phải bấm nút và xác nhận.
const early=()=>!!state?.closed?.opens&&Date.now()+(auth?.offset||0)<state.closed.opens,opensAt=()=>state.closed.openAt.replace(/^0/,'')+' AM';
const shut=()=>!!state?.closed,shutText='The register is closed, view only. Use the button on the Sales screen to open it.';
const LOCKED=new Set(['newOrder','resume','reopen','checkout','pay','save','retry','propose','settlement','cancel','deleteInvoice','refund','changeMethod','entry','quickEntry','editEntry','void','edit','manageCats','enterBalance','fixBalance','sendNow','dropJob','fixJob','madeIt','remake']);
let shutAt=0;
function paintShut(){
  document.documentElement.classList.toggle('shut',shut());shutAt=Date.now();
  $('logout').textContent=shut()?'Lock':'Close shift';syncPill();
}
function refreshShut(){shutAt=Date.now();refreshState()}
function shutHome(){
  const c=state.closed,n=queue().length;
  show('<h1>Sales</h1><article class="shutcard"><span class="sign" aria-hidden="true"><i>CLOSED</i></span><div class="grow"><h2>Register closed</h2><p>'+(c.auto?'The shift closed by itself at':'Shift closed at')+' '+c.time+' · business day '+vn(c.day)+'.</p>'+(early()?'<p><b>The register opens at '+opensAt()+'.</b></p>':'')+'<p class="muted">Receipts, cash flow and reports can still be viewed.</p></div><div class="row">'+btn('slip','Closing slip','grow',c.day)+btn('startShift',c.same?'Reopen shift':early()?'Open early':'Open a new shift','primary grow')+'</div></article>'+
    (n?'<article class="bad"><b>'+n+(n>1?' orders are':' order is')+' still on this device. Reopen the shift to send.</b></article>':'')+'<div class="lines"><div id="priorBox"></div></div><div class="launch"><div id="today"></div></div>');
  priorBanner();today();
}
async function openAgain(code){
  const r=await rpc('startShift',auth.token,code);
  auth=r.session;auth.offset=auth.now-Date.now();store('auth',auth);closeBox();
  start(r.data,false);notice(state.closed?shutText:'The register is open.',null,!state.closed);
}
const pinField=(id,label)=>field(id,label,'','type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required');
function startShift(){
  if(!state.closed.same&&early())return dialog('Open early','<p>This starts a new business day now. The register opens by itself at '+opensAt()+'.</p>','Open the register now',()=>openAgain(''));
  if(!state.closed.same)return openAgain('');
  dialog('Reopen shift','<p>Continue the shift of '+vn(state.closed.day)+'. No new shift is created. The closing cash is counted again when you close. The closing at '+state.closed.time+' stays on the slip.</p>'+pinField('againPin','Enter PIN'),'Reopen shift',()=>{
    const code=val('againPin');$('againPin').value='';return openAgain(code);
  });$('againPin').focus();
}

/* ---------- Hàng đợi đơn: đơn mới nằm trên máy cho tới khi máy chủ xác nhận ---------- */
let flushing=null,retryTimer,tries=0;
const queue=()=>load('queue')||[];
function forgetReports(){for(const k in cache)if(k.startsWith('report'))delete cache[k]}
function patchJob(key,change){return store('queue',queue().flatMap(j=>j.data.key!==key?[j]:change?[{...j,...change}]:[]))}
function flush(){
  if(shut())return Promise.resolve();
  if(!flushing)flushing=drain().finally(()=>{flushing=null;syncPill()});
  return flushing;
}
async function drain(){
  clearTimeout(retryTimer);
  while(auth&&state&&!shut()){
    const job=queue().find(j=>!j.error);if(!job)return;
    syncPill();
    let o;
    try{o=await api(job.action,job.data)}
    catch(e){
      if(expired(e)){fail(e);return}
      tries++;retryTimer=setTimeout(flush,[3000,8000,20000,60000][Math.min(tries-1,3)]);return;
    }
    tries=0;
    if(o.rejected){
      patchJob(job.data.key,{error:o.rejected});notice('An order was not saved: '+o.rejected);
      if(state)try{await loadMenu();if(selling){filters();products()}}catch{}
    }else{patchJob(job.data.key,null);synced(job,o)}
  }
}
function synced(job,o){
  delete cache.orders;forgetReports();
  if(!state)return;
  place(o,job.at);
  if(job.action==='save')notice('Order saved #'+o.no,null,true);
  if(receipt===o.id&&$('modal').open)showReceipt(o,true);
  if(tab===1&&!selling&&!$('modal').open&&!busy)loadOrders();else warm();
}
function syncPill(){
  tell();
  const el=$('sync'),q=queue(),bad=q.filter(j=>j.error).length,wait=q.length-bad;
  if(shut()){el.className='sync shut';el.textContent='Register closed'+(q.length?' · '+q.length+' waiting':'');return}
  el.className='sync '+(bad||tries>2&&wait?'error':wait||offline?'wait':'');
  el.textContent=bad?bad+' to review':wait?(tries?wait+' not sent, retrying':'Saving '+wait+'…'):offline?'Offline':'Register open';
}
function showQueue(){
  const q=queue();
  dialog('Orders waiting to save',q.length?'<p>These orders are only on this device. Do not delete the app until they are sent.</p>'+q.map(j=>'<article>'+pair(j.action==='pay'?'Paid · '+esc(j.data.method):'Saved order, unpaid',money(j.data.total))+(j.data.customer?'<small>'+esc(j.data.customer)+'</small>':'')+
    '<small>'+j.data.items.map(v=>v.qty+' × '+esc(v.name)).join(', ')+'</small>'+(j.error?'<p class="bad">'+esc(j.error)+'</p><div class="row">'+btn('dropJob','Discard','plain bad',j.data.key)+btn('fixJob','Fix in cart','primary grow',j.data.key)+'</div>':'')+'</article>').join('')+(q.some(j=>!j.error)&&!shut()?btn('sendNow','Send now','primary full'):''):
    empty('All orders are saved to Google Sheets.'));
}

/* ---------- Điều hướng ---------- */
function show(html){$('page').innerHTML=html;$('page').classList.remove('in');void $('page').offsetWidth;$('page').classList.add('in')}
/* ---------- Trượt liền mạch ---------- */
// Ô đang chọn nằm trên một nền riêng, trượt từ chỗ cũ sang chỗ mới sau mỗi lần vẽ lại.
const calm=matchMedia('(prefers-reduced-motion:reduce)');
let spots={};
function pills(){
  for(const s of document.querySelectorAll('.segment,#filters')){
    const on=s.querySelector('.active');if(!on||s.querySelector('.pill'))continue;
    const key=s.id||(s.closest('#cart')?'cart':s.closest('#themeRow')?'theme':'modal'),n=on.dataset.val,same=spots[key]?.n===n,old=spots[key],x=same?old.x:on.offsetLeft,w=same?old.w:on.offsetWidth,y=same?old.y:on.offsetTop,h=same?old.h:on.offsetHeight;if(!w)continue;
    const p=document.createElement('i');p.className='pill';p.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;s.prepend(p);s.classList.add('slid');spots[key]={n,x,w,y,h};
    if(old&&old.x!==x&&!calm.matches)p.animate([{transform:`translateX(${old.x+old.w/2-x-w/2}px) scaleX(${old.w/w})`},{transform:'none'}],{duration:320,easing:'cubic-bezier(.22,1.2,.36,1)'});
  }
}
addEventListener('resize',()=>{spots={};document.querySelectorAll('.pill').forEach(p=>p.remove());pills()});
function go(i,editing=false,prior=false){
  $('page').dataset.dir=i<tab||(i===tab&&selling&&!editing)?'back':'on';delete spots.filters;delete spots.periods;reportDay='';
  const hop=i!==tab&&!calm.matches;
  nav++;peek='';dropPull();closeBox();tab=i;selling=i===0&&editing;category='';window.scrollTo(0,0);
  if(!$('tabs').children.length)$('tabs').innerHTML=labels.map((l,j)=>btn('tab',icon(j)+l,'',j)).join('');
  $('tabs').style.setProperty('--i',i);
  [...$('tabs').children].forEach((b,j)=>{b.classList.toggle('active',i===j);if(i===j)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  if(hop)$('tabs').children[i].querySelector('svg').animate([{transform:'none'},{transform:'translateY(-5px) scale(1.12)'},{transform:'translateY(1px) scale(.96)'},{transform:'none'}],{duration:380,easing:'ease-out'});
  if((i||editing)&&!history.state?.otr)history.pushState({otr:1},'');
  if(selling){
    show(`<div class="sale"><section><div class="row"><h1 class="grow">${cart.table?'Table '+esc(cart.table):cart.no?'Edit order #'+esc(cart.no):'Choose items'}</h1><span class="muted" id="count"></span></div>${search('Find an item…')}<div id="filters"></div><div id="products"></div></section><aside id="cart" aria-label="Cart"></aside><div id="scrim" data-act="back"></div><div id="dock"></div></div>`);
    // Animation tạo transform trên .sale sẽ làm lệch thanh giỏ cố định, nên bỏ ở màn này.
    $('page').classList.remove('in');
    $('search').oninput=()=>products();filters();products(true);drawCart();
  }else if(i===0)home();
  else if(i===1)invoices(prior);
  else if(i===2){
    show(`<div class="row"><h1 class="grow">Menu</h1>${btn('manageCats','Categories')}${btn('edit','＋ Add item','primary')}</div>${search('Find an item…')}<div id="filters"></div><div id="products"></div>`);
    $('search').oninput=()=>products();filters();products(true);
  }else if(i===3)ledger();
  else drawReport();
}
function home(){
  if(shut())return shutHome();
  const n=cart.items.reduce((s,v)=>s+v.qty,0);
  show('<h1>Sales</h1><div class="launch">'+btn('newOrder','<span class="art" aria-hidden="true"><i></i><i></i><i></i></span>'+icon(8)+'New order','primary')+'<div id="today"></div></div><div class="lines">'+
    (n||attempt||cart.version?btn('resume','<span><b>Resume open order</b><small>'+n+' items · '+money(sub()-Math.max(0,cart.discount))+'</small></span>'+'<span aria-hidden="true">›</span>'):'')+'<div id="priorBox"></div></div><section id="making" aria-label="Orders in progress"></section>');
  priorBanner();today();seen=null;making();watchBoard(!board);
}
function notePrior(p){if(state&&p){state.prior=p;state.priorTime=Date.now();priorBanner()}}
function priorBanner(){
  const el=$('priorBox');if(!el||!state)return;
  const p=state.prior;
  el.innerHTML=p&&p.count?btn('priorOrders','<span><b>Unpaid receipts</b><small>'+p.count+' from previous days · '+money(p.amount)+'</small></span><span aria-hidden="true">›</span>','full'):'';
  if(!state.priorTime||Date.now()-state.priorTime<45000||state.checking)return;
  const active=state;active.checking=true;
  api('priorDue').then(v=>{if(state===active)notePrior(v)}).catch(e=>{if(state===active&&expired(e))fail(e)}).finally(()=>{active.checking=false});
}
// Hiện bản đã có ngay lập tức, tải bản mới ở nền, chỉ vẽ lại khi số liệu khác.
let reportAt=0;
async function view(key,fetcher,render,target){
  const id=nav,old=key&&cache[key];
  if(old)render(old);else $(target).innerHTML=skeleton(4);
  track(true);
  try{
    const v=await fetcher();if(!state)return;
    if(key)cache[key]=v;if(key==='report.day')reportAt=Date.now();
    if(id===nav&&(!old||JSON.stringify(old)!==JSON.stringify(v)))render(v);
    return true;
  }catch(e){
    if(id!==nav||!state)return;
    if(expired(e))return fail(e);
    if(old)notice('Showing earlier figures. '+plain(e));else $(target).innerHTML='<p class="empty oops">'+esc(plain(e))+'</p>'+btn('reload','Try again','full');
  }finally{track(false)}
}

/* ---------- Bán hàng ---------- */
function filters(){
  const cats=[...new Set(state.menu.filter(p=>tab||p.available).map(p=>p.category))];
  if(category&&!cats.includes(category))category='';
  $('filters').innerHTML=['',...cats].map(c=>btn('category',esc(c||'All'),c===category?'active':'',c)).join('');
  if(!tab){const m=hues();for(const b of $('filters').children){const c=m.get(b.dataset.val);if(c)b.style.setProperty('--c',c)}}
  pills();
}
let tiles=new Map();
// Mỗi nhóm món một màu, theo thứ tự nhóm xuất hiện trong menu.
const HUES=['#e3bf98','#bcd79a','#ffc978','#f2b8a0','#dfb3dc','#f0d870','#a9cfe0'];
function hues(){const m=new Map();for(const p of state.menu)if(!m.has(p.category))m.set(p.category,HUES[m.size%HUES.length]);return m}
function products(enter){
  if(!$('products'))return;
  const inCart=new Set(cart.items.map(v=>v.id));
  const a=state.menu.filter(p=>(tab||p.available||inCart.has(p.id))&&(!category||p.category===category)&&norm(p.name).includes(norm(val('search'))));
  const box=$('products');
  if(tab){
    box.className='list two';box.innerHTML=a.map(p=>`<article class="row"><span class="emoji">${esc(p.icon||'☕')}</span><span class="grow"><b>${esc(p.name)}</b><small>${esc(p.category)}</small></span><div class="right"><b>${money(p.price)}</b><small class="${p.available?'good':'bad'}">${p.available?'Available':'Hidden'}</small></div>${btn('edit','Edit','',p.id)}</article>`).join('')||empty('No matching items.');
    return;
  }
  $('count').textContent=a.length+' items';
  const groups=new Map();
  for(const p of a){const m=p.category==='Wine'&&p.name.match(/^(.+) · (Glass|Bottle)$/),k=m?'wine:'+m[1]:p.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
  tiles=new Map();const num=counts(),hue=hues();
  box.className='grid';
  box.innerHTML=[...groups].map(([k,g],i)=>{const html=tileHTML(g,num);tiles.set(k,{g,sig:sigOf(g,num),el:null});return `<div class="tile ${g.some(p=>inCart.has(p.id))?'chosen':''}" data-tile="${esc(k)}" style="--n:${i};--c:${hue.get(g[0].category)}">${html}</div>`}).join('')||empty('No matching items.');
  for(const el of box.children){const t=tiles.get(el.dataset.tile);if(t)t.el=el}
  if(enter){void box.offsetWidth;box.classList.add('in')}
}
// Đếm số lượng một lần cho cả menu thay vì dò lại giỏ ở từng ô.
function counts(){const m=new Map();for(const v of cart.items)m.set(v.id,(m.get(v.id)||0)+v.qty);return m}
function tileHTML(g,num=counts()){
  const qty=id=>num.get(id)||0,p=g[0];
  if(p.category==='Wine'&&/ · (Glass|Bottle)$/.test(p.name))return '<div class="wine"><span class="emoji">'+esc(p.icon||'🍷')+'</span><b>'+esc(p.name.replace(/ · (Glass|Bottle)$/,''))+'</b>'+g.map(v=>btn('add','<span>'+esc(v.name.split(' · ').pop())+' '+(qty(v.id)?'<em>'+qty(v.id)+'</em>':'')+'</span>'+money(v.price),'',v.id)).join('')+'</div>';
  const n=qty(p.id);
  return btn('add',`<span class="emoji">${esc(p.icon||'☕')}</span><b>${esc(p.name)}</b><strong>${money(p.price)}</strong>${n?'<em>'+n+'</em>':''}`,'product',p.id)+
    (n?`<div class="tools2"><button type="button" data-act="cupOf" data-val="${esc(p.id)}" aria-label="Customize one ${esc(p.name)}">${icon(9)}</button><button type="button" data-act="minusOf" data-val="${esc(p.id)}" aria-label="Remove one ${esc(p.name)}">−</button></div>`:'');
}
// Nút nhanh trên ô món tác động vào dòng tiêu chuẩn, nếu không có thì dòng thêm sau cùng.
function lineOf(id){const i=cart.items.findIndex(v=>v.id===id&&(!v.pref||v.pref==='Iced'));return i>=0?i:cart.items.findLastIndex(v=>v.id===id)}
const stepper=(v,i)=>`<div class="step"><button type="button" data-act="lineMinus" data-val="${i}" aria-label="Remove one ${esc(v.name)}">−</button><b>${v.qty}</b><button type="button" data-act="linePlus" data-val="${i}" aria-label="Add one ${esc(v.name)}">＋</button></div>`;
// Chỉ thay đúng ô món vừa đổi, không vẽ lại cả menu.
const sigOf=(g,num)=>g.map(p=>num.get(p.id)||0).join();
function refreshTiles(){
  const num=counts();
  for(const t of tiles.values()){
    const sig=sigOf(t.g,num),el=t.el;if(sig===t.sig||!el)continue;
    t.sig=sig;el.innerHTML=tileHTML(t.g,num);el.classList.toggle('chosen',t.g.some(p=>num.has(p.id)));
    el.classList.remove('bump');requestAnimationFrame(()=>el.classList.add('bump'));
  }
}
// Tên khách: ô trong giỏ và ô lúc thanh toán ghi vào cùng một chỗ.
const customerField=id=>field(id,'Customer name (optional)',cart.customer||'','maxlength="60" placeholder="Name on the bill" autocomplete="off" autocapitalize="words" enterkeyhint="done"');
function watchCustomer(id){
  const el=$(id);el.oninput=()=>{cart.customer=el.value;persist();const same=id==='payer'&&$('customer');if(same)same.value=el.value};
  el.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el.blur()}};
}
const sub=()=>php(cart.items.reduce((s,p)=>s+p.qty*p.price,0));
function stale(v){
  if(cart.status==='PAID'&&cart.originalIds?.includes(v.id))return false;
  return !state.menu.some(p=>p.id===v.id&&p.available&&p.name===v.name&&extras(p.category,v.pref).every(o=>o[1]!==undefined)&&unitPrice(p,v.pref)===v.price);
}
let drawn=new Set();
function drawCart(){
  const el=$('cart');if(!el||!selling)return;
  const n=cart.items.reduce((s,v)=>s+v.qty,0),locked=!!attempt,keys=new Set(cart.items.map(v=>v.id+'|'+v.pref)),scroll=el.querySelector('.list')?.scrollTop||0;
  el.innerHTML=`<div class="row"><h2 class="grow">${esc(cart.no?'#'+cart.no:'Cart')} · ${n}</h2>${locked||!n?'':btn('clear','Clear','plain bad')}${btn('back','×','plain close mobile')}</div>
  <div class="list">${cart.items.map((v,i)=>`<div class="item ${drawn.has(v.id+'|'+v.pref)?'':'new'}">${locked?`<span class="info"><b>${esc(v.name)}</b></span>× ${v.qty}`:btn('cup',`<b>${esc(v.name)}</b><small>${esc(v.pref||'Iced')}${stale(v)?' · <span class="bad">Price changed</span>':''}</small>`,'info',i)+stepper(v,i)}<strong>${money(v.price*v.qty)}</strong></div>`).join('')||empty('Tap an item to add it.')}</div>
  ${locked?'<p>Status unknown. Keep the order open and retry.</p>'+btn('retry','Retry transaction','primary full'):
  `<div class="segment">${types.map(t=>btn('type',t,cart.type===t?'active':'',t)).join('')}</div>
  ${customerField('customer')}<div class="row"><div class="grow muted">Subtotal<b class="block" style="color:var(--ink)">${money(sub())}</b></div><div class="grow">${field('discount','Discount (₱)',cart.discount>0?cart.discount:'','inputmode="decimal" maxlength="12" placeholder="0" autocomplete="off"')}</div></div><div id="totals"></div>`}`;
  const list=el.querySelector('.list');if(scroll)list.scrollTop=scroll;if(cart.items.some(v=>!drawn.has(v.id+'|'+v.pref)))list.querySelector('.new:last-child')?.scrollIntoView({block:'nearest'});
  drawn=keys;
  if(!locked)watchCustomer('customer');
  if(!locked)$('discount').oninput=()=>{cart.discount=val('discount')===''?0:number('discount');if(isNaN(cart.discount))cart.discount=-1;persist();totals()};
  totals();pills();
}
function totals(){
  const total=php(sub()-cart.discount),err=total<0||cart.discount<0,n=cart.items.reduce((s,v)=>s+v.qty,0),paid=cart.status==='PAID',off=err||(!n&&!paid);
  if(!attempt){
    $('totals').innerHTML=pair('Total',err?'Invalid discount':money(total),'total')+
      (cart.items.some(stale)?btn('refresh','Refresh prices','full'):paid?btn('propose','Save changes','primary full'):
      '<div class="row">'+btn('save',cart.no?'Update':'Save order','grow')+btn('checkout','Pay','primary grow')+'</div>');
    $('totals').querySelectorAll('button').forEach(b=>{if(b.dataset.act!=='refresh')b.disabled=off});
  }
  const dock=$('dock');
  dock.classList.toggle('off',!n&&!paid&&!attempt);
  dock.innerHTML='<div class="row">'+(attempt?btn('retry','Retry transaction','primary full'):btn('cart',icon(7)+'<b class="bump">'+n+'</b>')+
    btn(paid?'propose':'checkout','<span>'+(paid?'Save edits':'Pay')+'</span><b class="grow right">'+(err?'Review discount':money(total))+'</b>','primary grow'))+'</div>';
  if(!attempt)dock.querySelector('.primary').disabled=off;
}
function changed(){persist();refreshTiles();drawCart()}
function lineQty(i,delta){
  if(attempt)return;const v=cart.items[i];if(!v)return;
  if(!v.pref)v.pref='Iced';v.qty=Math.min(999,v.qty+delta);cart.items=cart.items.filter(k=>k.qty>0);changed();
}
function add(id){
  if(attempt)return notice('Check the pending transaction.');
  let v=cart.items.find(p=>p.id===id&&(!p.pref||p.pref==='Iced'));
  if(!v){const p=state.menu.find(p=>p.id===id&&p.available);if(!p)return;v={id,name:p.name,price:p.price,qty:0};cart.items.push(v)}
  if(!v.pref)v.pref='Iced';v.qty=Math.min(999,v.qty+1);navigator.vibrate?.(8);changed();
}
const prefGroups=[['Regular','Less sugar','Extra sugar'],['Iced','Hot','Extra ice','Less ice']];
/* Tùy chọn theo nhóm món: mỗi nhóm có các bộ {name,many,items:[[tên, giá thêm]]}. */
// Tên tùy chọn đi chung trong pref và giá món là giá đã cộng, nên giỏ, hóa đơn, phiếu in và bảng đơn đang làm dùng chung một đường.
const optionsOf=cat=>state.options?.[cat]||[];
// Thực đơn và tùy chọn luôn được tải cùng nhau, để giá trên máy khớp với máy chủ.
async function loadMenu(){const s=state,r=await api('categoryList');if(state!==s)return;state.menu=r.menu;state.menuCats=r.names;state.options=r.options;saveState()}
const basePrefs=new Set(prefGroups.flat());
function extras(cat,pref){
  const all=new Map(optionsOf(cat).flatMap(g=>g.items));
  return (pref||'').split(' · ').filter(k=>k&&!basePrefs.has(k)).map(k=>[k,all.get(k)]);
}
const extraSum=(cat,pref)=>php(extras(cat,pref).reduce((s,o)=>s+(o[1]||0),0));
const unitPrice=(p,pref)=>php(p.price+extraSum(p.category,pref));
const plus=v=>v?' <em>'+(v<0?'−':'+')+tag(Math.abs(v))+'</em>':'';
function editCup(i){
  if(attempt)return;
  const v=cart.items[i],parts=(v.pref||'Iced').split(' · '),p=state.menu.find(k=>k.id===v.id),cat=p?.category||'',sets=optionsOf(cat),base=php(v.price-extraSum(cat,v.pref));
  const chips=(name,list,on,many)=>'<div class="chips'+(many?' many':'')+'">'+list.map(([k,a,value=k])=>`<label><input type="${many?'checkbox':'radio'}" name="${name}" value="${esc(value)}" ${on(value)?'checked':''}><span>${esc(k)}${plus(a)}</span></label>`).join('')+'</div>';
  const has=g=>g.items.find(o=>parts.includes(o[0]))?.[0]||'';
  dialog('Customize one · '+esc(v.name),sets.map((g,j)=>'<b>'+esc(g.name)+'</b>'+(g.many?chips('opt'+j,g.items,k=>parts.includes(k),true):chips('opt'+j,[['Regular',0,''],...g.items],k=>k===has(g)))).join('')+
    prefGroups.map((g,j)=>'<b>'+['Sugar','Preparation'][j]+'</b>'+chips('pref'+j,g.map(k=>[k,0]),k=>(g.find(x=>parts.includes(x))||g[0])===k)).join('')+(sets.length?'<div id="cupPrice" aria-live="polite"></div>':''),'Apply to this item',()=>{
    const pref=read();
    if(pref!==(v.pref||'')){
      const dest=cart.items.find(k=>k.id===v.id&&(k.pref||'')===pref);
      if(dest&&dest.qty>=999)throw Error('Quantity limit reached.');
      v.qty--;if(dest)dest.qty++;else cart.items.push({...v,qty:1,pref,price:php(base+extraSum(cat,pref))});
      cart.items=cart.items.filter(k=>k.qty>0);
    }
    closeBox();changed();
  });
  const picked=n=>[...$('content').querySelectorAll('[name='+n+']:checked')].map(b=>b.value);
  const read=()=>[...[0,1].flatMap(j=>picked('pref'+j)).filter(k=>k!=='Regular'),...sets.flatMap((g,j)=>picked('opt'+j))].filter(Boolean).join(' · ');
  const paint=()=>{const a=extraSum(cat,read());$('cupPrice').innerHTML=pair(a?money(base)+' '+(a<0?'−':'+')+' '+money(Math.abs(a)):'One item',money(php(base+a)),'total')};
  if(sets.length){$('content').querySelector('form').onchange=paint;paint()}
}
function checkout(method=cash){
  if(!cart.items.length||cart.discount<0||cart.discount>sub()||cart.items.some(stale))throw Error('Check items and discount.');
  const due=php(sub()-cart.discount);
  dialog('Pay',pair('Amount due',money(due),'total')+customerField('payer')+'<div class="segment">'+methods.map(m=>btn('method',m,m===method?'active':'',m)).join('')+'</div>'+
    (method===cash?amountField('received','Cash received (₱)')+'<div class="quick">'+btn('denom','Exact','',due)+[100,200,500,1000].map(n=>btn('denom','₱'+n,'',n)).join('')+'</div><div id="change"></div>'+select('changeMethod','Return change via',methods,cash):tick('verified','Bank transfer received in full'))+
    '<button type="button" id="pay" data-act="pay" class="primary full" disabled>Confirm payment</button>');
  watchCustomer('payer');
  if(method===cash){$('received').oninput=calc;calc()}
  else $('verified').onchange=()=>{$('pay').disabled=!$('verified').checked};
  pills();
}
function calc(){
  const diff=php(number('received')-php(sub()-cart.discount));
  $('pay').disabled=!(diff>=0);
  $('change').innerHTML=pair(diff<0?'Balance due':'Change',isNaN(diff)?'—':money(Math.abs(diff)),diff<0?'bad':'good');
}
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Manila',dateStyle:'short',timeStyle:'medium'});
function localReceipt(d){
  const [day,time]=clock.format(new Date(Date.now()+(auth.offset||0))).split(' ');
  return {...d,no:'',day:state.today,actualDay:day,time,subtotal:php(d.items.reduce((s,v)=>s+v.qty*v.price,0)),status:'PAID',change:d.method===cash?php(d.cash-d.total):''};
}
function submitOrder(action){
  if(!attempt){
    const data={...cart,customer:(cart.customer||'').trim(),key:uuid(),total:php(sub()-cart.discount)};
    if(action==='pay'){
      data.method=$('received')?cash:bank;
      if(data.method===cash){data.cash=number('received');data.changeMethod=val('changeMethod')}else data.confirmed=$('verified').checked;
    }
    // Đơn mới: ghi vào hàng đợi trên máy rồi trả màn hình ngay. Mã giao dịch chống ghi trùng khi gửi lại.
    if(!cart.version&&store('queue',[...queue(),{action,data,at:Date.now()}])){
      cart=blank();persist();closeBox();
      if(action==='pay')bigChange(localReceipt(data));else notice('Order received, saving…');
      products();drawCart();$('cart')?.classList.remove('open');flush();return;
    }
    attempt={action,data};persist();
  }
  return sendAttempt();
}
async function sendAttempt(){
  const req=attempt;let o;
  try{o=await api(req.action,req.data)}
  catch(e){closeBox();if(state)drawCart();throw e}
  if(o.rejected){
    attempt=null;persist();closeBox();drawCart();
    try{await loadMenu();filters();products();drawCart()}catch{}
    throw Error(o.rejected);
  }
  delete cache.orders;forgetReports();
  if(o.day!==state.today){state.prior=null;state.priorTime=1}
  cart=blank();attempt=null;persist();place(o);$('cart')?.classList.remove('open');
  if(selling){products();drawCart()}
  if(req.action==='pay')bigChange(o);else{closeBox();notice('Order saved #'+o.no,null,true)}
  warm();
}

/* ---------- Hóa đơn ---------- */
const statuses={UNPAID:'Unpaid',PAID:'Paid',REFUNDED:'Refunded'};
const stamp=v=>{Object.defineProperty(v,'loaded',{value:Date.now(),configurable:true});return v};
let priorMode=false,pageNo=0,ordersAt=0;
// Lọc và tìm trên máy chủ, vì mỗi lần chỉ tải 30 hóa đơn.
let billFilter='',nextFilter='';
const FILTERS=[['','All'],['UNPAID','Unpaid'],['cash',cash],['bank',bank],['REFUNDED','Refunded']];
function invoices(prior){
  priorMode=prior;pageNo=0;billFilter=nextFilter;nextFilter='';const find=search('Number, customer or item');
  show(prior?'<h1>Unpaid · Previous days</h1><div class="tools">'+find+btn('chooseOrder','Today')+'</div><div id="results"></div>':
    '<h1>Receipts</h1><div class="tools wide">'+find+field('day','Business day',state.today,'type="date"')+'</div><div class="chiprow" id="billFilter">'+FILTERS.map(([k,t])=>btn('billFilter',t,k===billFilter?'active':'',k)).join('')+'</div><div id="queued"></div><div id="results"></div>');
  let wait;$('search').oninput=()=>{clearTimeout(wait);wait=setTimeout(()=>{if($('results'))loadOrders()},450)};
  if(!prior)$('day').onchange=()=>loadOrders();
  loadOrders();
}
function loadOrders(page=0){
  if(!$('results'))return;
  nav++;pageNo=page;
  const q=val('search'),day=priorMode?'':val('day'),plainView=!priorMode&&!q&&!page&&!billFilter&&(!day||day===state.today);
  if($('queued')){const j=queue().filter(j=>!j.error);$('queued').innerHTML=j.length&&!shut()?'<article><b>Saving '+j.length+' order(s) · '+money(j.reduce((s,v)=>s+v.data.total,0))+'</b></article>':''}
  return view(plainView?'orders':'',async()=>stamp(await api('orderPage',{prior:priorMode,q,day:plainView?'':day,page,...(billFilter&&!priorMode?{f:billFilter}:{})})),drawOrders,'results');
}
function drawOrders(r){
  state.today=r.today;if($('day')&&!$('day').value)$('day').value=r.day;
  orders=r.list;ordersAt=r.loaded;notePrior(r.prior);
  const {count,amount,pages,page}=r;pageNo=page;
  const pager=pages>1?'<div class="row">'+(page?btn('orderPage','‹ Previous','',page-1):'')+'<b class="grow" style="text-align:center">Page '+(page+1)+' / '+pages+'</b>'+(page+1<pages?btn('orderPage','Next ›','',page+1):'')+'</div>':'';
  $('results').innerHTML=(r.found?r.found.n?'<article class="found"><b>'+billCount(r.found.n)+' · '+money(r.found.sum)+'</b></article>':'':count?'<article><b>Unpaid receipts: '+count+' · '+money(amount)+'</b></article>':'')+(orders.map(invoiceCard).join('')||empty(r.found?'No matching receipts.':'No receipts.'))+pager;
}
function invoiceCard(o){
  const current=o.day===state.today;
  const head=`<div class="row"><b class="grow">#${esc(o.no)}${o.table?' · Table '+esc(o.table):''}</b><span class="badge ${o.status==='PAID'?'good':o.status==='REFUNDED'?'bad':''}">${statuses[o.status]}</span></div>${o.customer?'<div class="who">'+esc(o.customer)+'</div>':''}
    <small>${vn(o.day)} · ${o.time} · ${esc(o.method||o.type)}</small><div class="row"><strong class="grow">${money(o.total)}</strong>${current?'<span class="hint"></span>':''}</div>`;
  return `<article class="bill">${current?`<details data-bill="${esc(o.id)}"><summary>${head}</summary><div class="items" aria-live="polite"></div></details>`:head}<div class="row acts">
    ${btn('deleteInvoice','Delete','plain bad',o.id)}${o.status==='UNPAID'?btn('cancel','Cancel','plain bad',o.id)+btn('reopen','Open order','',o.id):
      (o.pending?btn('settlement','Settle balance','primary',o.pending):o.status==='PAID'?btn('reopen','Edit order','',o.id):'')+(o.status==='PAID'&&!o.pending?btn('changeMethod','Payment','',o.id):'')+(o.status==='PAID'&&!o.pending&&o.total?btn('refund','Refund','plain bad',o.id):'')+btn('view','View / Print','',o.id)}</div></article>`;
}
document.addEventListener('toggle',async e=>{
  const box=e.target;
  if(!box.matches?.('details[data-bill]')||!box.open||box.dataset.loading)return;
  const card=orders.find(v=>v.id===box.dataset.bill);if(!card||!state)return;
  if(box.dataset.ready&&Date.now()-Number(box.dataset.ready)<30000)return;
  const panel=box.querySelector('.items');box.dataset.loading='1';if(!panel.innerHTML)panel.textContent='Loading items…';
  try{
    const bill=card.quick&&Date.now()-ordersAt<30000?card.quick:await api('preview',{id:card.id});
    if(!box.isConnected)return;box.dataset.ready=Date.now();
    panel.innerHTML='<b>'+bill.items.reduce((n,i)=>n+Number(i.qty),0)+' items · '+esc(bill.type)+'</b>'+(bill.pending?'<p>Adjustment pending. Showing confirmed items.</p>':'')+
      bill.items.map(i=>'<div class="pair"><b>'+Number(i.qty)+' ×</b><span>'+esc(i.name)+(i.pref?'<small>'+esc(i.pref)+'</small>':'')+'</span></div>').join('')+(bill.note?'<div>'+esc(bill.note)+'</div>':'');
  }catch(err){if(expired(err))return fail(err);panel.textContent='Could not load items. Collapse and reopen to retry.'}
  finally{delete box.dataset.loading}
},true);
async function reopen(id){
  if(attempt)return notice('Check the pending transaction in the cart first.');
  if((cart.items.length||cart.version||cart.table||cart.note||cart.customer||cart.discount)&&!await ask('Replace the current cart? Unsaved edits will be lost.','Replace'))return;
  const o=await api('detail',{id});
  if(!['PAID','UNPAID'].includes(o.status)||o.pending)throw Error('Order is no longer editable.');
  cart={...o,originalIds:o.items.map(v=>v.id)};persist();go(0,true);
}
// Thu tiền xong: tiền trả lại hiện thật to. Hóa đơn chỉ mở khi cần.
let big=null;
function bigChange(o){
  const back=Number(o.change)||0;
  dialog('Paid','<div class="bigpay '+(back?'':'even')+'"><small>'+(back?'Give back':'Paid in full, no change')+'</small><strong>'+money(back||o.total)+'</strong></div>'+
    pair('Bill total',money(o.total))+(o.method===cash?pair('Received',money(o.cash)):pair('Payment',esc(o.method)))+(back&&o.changeMethod&&o.changeMethod!==cash?pair('Return via',esc(o.changeMethod)):'')+'<p id="bigNo" class="muted">'+(o.no?'Saved #'+esc(o.no):'Saving order…')+'</p>'+
    '<div class="row">'+btn('seeBill','Receipt','grow')+btn('nextOrder','Next order','primary grow')+'</div>');
  big=o;receipt=o.id;
}
function showReceipt(o,update){
  if(update&&big?.id===o.id){big={...o,change:big.change};$('bigNo').textContent='Saved #'+o.no;return}
  const c=state.settings,scroll=$('modal').scrollTop;
  const logo=/^https:\/\//i.test(c.logo)?'<img referrerpolicy="no-referrer" src="'+esc(c.logo)+'" alt="">':'<img alt="ON THE ROCKS" src="icons/receipt-logo.png">';
  const html=`<section class="paper w${c.width==='58'?58:80}">${logo}<h2>${esc(c.name)}</h2>
  ${[c.address,c.phone].filter(Boolean).map(v=>'<div>'+esc(v)+'</div>').join('')}
  <hr><b>SALES RECEIPT</b><div>${o.no?'#'+esc(o.no):'Getting number…'}</div><div>${vn(o.actualDay||o.day)} · ${o.time}</div>${o.actualDay&&o.actualDay!==o.day?'<div>Business day · '+vn(o.day)+'</div>':''}
  <div>${esc(o.type)}${o.table?' · Table '+esc(o.table):''}</div>${o.customer?'<div>Customer · '+esc(o.customer)+'</div>':''}${o.status==='REFUNDED'?'<b>REFUNDED</b>':o.status==='UNPAID'?'<b>UNPAID</b>':''}<hr>
  ${o.items.map(v=>'<div class="left">'+esc(v.name)+(v.pref?' · '+esc(v.pref):'')+'</div>'+pair(v.qty+' × '+money(v.price),money(php(v.qty*v.price)))).join('')}<hr>
  ${pair('Subtotal',money(o.subtotal))}${pair('Discount',money(o.discount))}${pair('<b>Total</b>',money(o.total),'grand')}
  ${o.adjusted?'<b>Adjusted order</b>':''}${pair(o.adjusted?'Original payment':'Payment',esc(o.method))}${!o.adjusted&&o.method===cash?pair('Received',money(o.cash))+pair('Change',money(o.change)):''}
  ${o.note?'<p>Notes · '+esc(o.note)+'</p>':''}<hr>${esc(c.footer)}</section>`;
  $('printer').innerHTML=o.no?html:'';
  const fresh=!o.no,mark=fresh||update?'<div class="done"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25"/><path d="M15 27l8 8 15-17" '+(update?'style="animation:none"':'')+'/></svg><b>'+(update?'Order saved #'+esc(o.no):'Paid'+(o.change?' · Change '+money(o.change):''))+'</b></div>':'';
  dialog('Receipt',mark+html+'<div class="row">'+btn('close','Done','grow')+btn('print',o.no?'Print / Save PDF':'Waiting for number…','primary grow')+'</div>');
  // Chỉ hiện trên màn hình, không in ra giấy.
  if(o.paidLog)$('content').querySelector('.paper').insertAdjacentHTML('afterend',o.paidLog.map(v=>'<small class="was-entry">Payment changed '+esc(v.at)+' · '+esc(v.from)+' → '+esc(v.to)+'</small>').join(''));
  $('content').querySelector('[data-act=print]').disabled=!o.no;
  receipt=o.id;if(update)$('modal').scrollTop=scroll;
}
// Đổi phương thức của hóa đơn đã trả. Số tiền không đổi.
async function changeMethod(id){
  const o=await api('detail',{id}),key=uuid(),to=methods.find(m=>m!==o.method),past=orders.find(v=>v.id===id)?.day<state.today;
  if(o.status!=='PAID'||o.pending)return notice('Only a paid receipt can be changed.');
  dialog('Change payment · #'+esc(o.no),(o.adjusted?'':pair('Amount',money(o.total)))+pair('Now',esc(o.method))+pair('Change to',esc(to),'total')+(o.adjusted?'<p class="muted">Only the original payment changes. What was collected or refunded when the order was edited stays as it is.</p>':'')+(past?'<p class="muted">The shift of that past day is closed: its totals and closing slip are recalculated, the counted cash stays the same.</p>':'')+
    (to===bank?tick('got','Bank transfer received in full').replace('<input','<input required'):''),'Change to '+esc(to.toLowerCase()),async()=>{
    await api('changeMethod',{id,key,from:o.method,to});
    cache={};peek='';closeBox();loadOrders(pageNo);notice('Receipt #'+o.no+' is now '+to.toLowerCase()+'.',null,true);
  });
}
function reason(action,id){
  const o=orders.find(v=>v.id===id);
  dialog(action==='refund'?'Full refund '+money(o.total):'Void entry',(action==='refund'?select('refundMethod','Refund via',methods,o.method):'')+field('reason','Reason','','required maxlength="150"'),'Confirm',async()=>{
    await api(action,{id,reason:val('reason'),method:action==='refund'?val('refundMethod'):undefined});
    cache={};closeBox();if(action==='refund')loadOrders(pageNo);else ledger();
  });
}
async function settlement(key){
  const r=await api('request',{key}),d=php(r.total-r.old),o=orders.find(v=>v.id===r.id)||await api('detail',{id:r.id}),past=d&&o.day<state.today;
  dialog('Adjust receipt',pair('Old total',money(r.old))+pair('New total',money(r.total))+pair(d<0?'Refund due':'Collect balance',money(Math.abs(d)),'total')+(d?select('settleMethod','Method',methods,past?o.method:undefined):'')+(past?'<p class="muted">'+'This is counted on '+vn(o.day)+', the day of the receipt, not today. The totals and closing slip of that day are recalculated.'+'</p>':''),
    d<0?'Confirm refund':d>0?'Confirm collected':'Confirm update',async()=>{
      const o=await api('settle',{...r,confirmed:true,method:d?val('settleMethod'):''});
      cache={};go(1);showReceipt(o);
    });
}

/* ---------- Menu ---------- */
function edit(id){
  const p=state.menu.find(v=>v.id===id)||{id:uuid(),available:true};
  dialog(id?'Edit item':'Add item',field('name','Item name',p.name,'required maxlength="80"')+field('cat','Category',p.category,'required maxlength="50" list="catChoices"')+'<datalist id="catChoices">'+[...new Set([...(state.menuCats||[]),...state.menu.map(p=>p.category)])].sort().map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist>'+
    amountField('price','Price (₱)',p.price)+field('emoji','Icon',p.icon,'maxlength="12"')+tick('available','Available',p.available),'Save item',async()=>{
    state.menu=await api('product',{...p,name:val('name'),price:number('price'),category:val('cat'),icon:val('emoji'),available:$('available').checked});
    saveState();closeBox();filters();products();notice('Item saved.',null,true);
  });
}
const saveState=()=>{const {prior,priorTime,checking,...rest}=state;store('state',rest)};
async function manageCats(){
  await loadMenu();category='';filters();products();
  dialog('Categories',btn('newCat','＋ Add category','primary full')+state.menuCats.map(n=>{
    const c=state.menu.filter(v=>v.category===n).length,sets=optionsOf(n),o=sets.flatMap(g=>g.items);
    return '<article class="catrow"><div class="row"><div class="grow"><b>'+esc(n)+'</b><small>'+c+(c===1?' item':' items')+'</small></div>'+btn('renameCat','Rename','plain',n)+btn('removeCat','Delete','plain bad',n)+'</div>'+
      '<button type="button" class="full opts" data-act="catOptions" data-val="'+esc(n)+'"><span class="grow"><b>'+(o.length?'Options':'＋ Add options')+'</b><small>'+(o.length?o.map(([k,a])=>esc(k)+plus(a)).join(', '):'For example extra shot, nut milk')+'</small></span><span aria-hidden="true">›</span></button></article>';
  }).join(''));
}
let og=null;
function catOptions(cat){og={cat,sets:optionsOf(cat).map(g=>({...g,items:g.items.map(o=>[...o])}))};if(!og.sets.length)addSet();else drawOptions()}
const addSet=()=>{keepOptions();og.sets.push({name:'',many:true,items:[['','']]});drawOptions('ogName'+(og.sets.length-1))};
// Vẽ lại sau mỗi lần thêm, bớt dòng. Chữ đang gõ được đọc lại trước đó.
function keepOptions(){og.sets.forEach((g,j)=>{if(!$('ogName'+j))return;g.name=val('ogName'+j);g.items=g.items.map((o,k)=>$('ogItem'+j+'_'+k)?[val('ogItem'+j+'_'+k),val('ogPrice'+j+'_'+k)]:o)})}
function drawOptions(focus){
  const top=$('modal').open?$('modal').scrollTop:0,many=og.sets.length>1;
  dialog('Options · '+esc(og.cat),'<p class="muted">Shown when you customize an item in '+esc(og.cat)+'. The amount is added to the item price.</p>'+og.sets.map((g,j)=>'<article class="ogset"><div class="row">'+field('ogName'+j,'Set name',g.name,'maxlength="30" placeholder="'+(g.many?'Extras':'Milk')+'" autocomplete="off"').replace('<label>','<label class="grow">')+btn('ogDrop','Remove set','plain bad',j)+'</div>'+
    '<div class="segment" id="ogKind'+j+'">'+btn('ogKind','Pick several',g.many?'active':'',j+'|1')+btn('ogKind','Pick one',g.many?'':'active',j+'|')+'</div><small>'+(g.many?'Added on top, such as an extra shot.':'Replaces the regular one, such as nut milk. "Regular" is always the first choice.')+'</small>'+
    '<div class="ogrows">'+g.items.map((o,k)=>'<div class="ogrow"><input id="ogItem'+j+'_'+k+'" value="'+esc(o[0])+'" maxlength="40" aria-label="Option name" placeholder="'+(g.many?'Extra shot':'Nut milk')+'" autocomplete="off"><span class="ogprice"><i aria-hidden="true">+₱</i><input id="ogPrice'+j+'_'+k+'" value="'+esc(o[1])+'" inputmode="decimal" maxlength="8" aria-label="Added price" placeholder="0" autocomplete="off"></span><button type="button" class="plain bad" data-act="ogCut" data-val="'+j+'|'+k+'" aria-label="Remove option">×</button></div>').join('')+'</div>'+btn('ogMore','＋ Add option','plain',j)+'</article>').join('')+
    btn('ogSet','＋ Add another set','full'),'Save options',saveOptions);
  $('modal').scrollTop=top;pills();if(focus)$(focus)?.focus();
}
async function saveOptions(){
  keepOptions();const seen=new Set(),sets=[];
  for(const g of og.sets){
    const items=g.items.filter(o=>o[0]||o[1]!=='').map(([name,price])=>{
      name=name.replace(/\s+/g,' ');const n=price===''?0:/^\d+([.]\d{1,2})?$/.test(price)?Number(price):NaN,k=norm(name);
      if(!name)throw Error('An option has a price but no name.');
      if(!(n<1e6))throw Error('Check the price of "'+name+'".');
      if(name.includes(' · ')||[...basePrefs].some(b=>norm(b)===k))throw Error('"'+name+'" is already used by the app. Choose another name.');
      if(seen.has(k))throw Error('"'+name+'" is listed twice in this category.');
      seen.add(k);return [name,n];
    });
    if(!items.length)continue;
    if(!g.name)throw Error('Name the set that contains "'+items[0][0]+'".');
    sets.push({name:g.name,many:g.many,items});
  }
  await api('saveOptions',{category:og.cat,sets});await manageCats();notice('Options saved for '+og.cat+'.',null,true);
}
function catForm(name){dialog(name?'Rename category':'Add category',field('catName','Category name',name,'required maxlength="50"'),'Save',()=>changeCat(name?'rename':'add',name,val('catName')))}
async function changeCat(op,name,target){await api('changeCategory',{op,name,target,items:state.menu.filter(v=>v.category===name).map(p=>[p.id,p.version])});await manageCats()}

/* ---------- Thu chi ---------- */
// Mỗi ngày một nhóm kèm tổng thu, tổng chi. Khoản chi hay lặp lại thành nút ghi nhanh.
let ledgerDays=14;
const dayName=d=>d===state.today?'Today':d===shiftDay(state.today,-1)?'Yesterday':vn(d);
function repeats(a){
  const from=shiftDay(state.today,-60),m=new Map();
  for(const v of a){
    if(v.type!=='EXPENSE'||v.status==='VOID'||v.order||v.day<from)continue;
    const note=entryParts(v.note).desc.trim(),k=v.category+'|'+norm(note),o=m.get(k);if(!note||note.length>40)continue;
    if(o)o.n++;else m.set(k,{n:1,category:v.category,note,amount:v.amount,method:v.method});
  }
  return [...m.values()].filter(v=>v.n>1).sort((x,y)=>y.n-x.n).slice(0,4);
}
function ledger(){
  nav++;show('<h1>Cash flow</h1><div class="row">'+btn('entry','＋ Income','grow','INCOME')+btn('entry','＋ Expense','primary grow','EXPENSE')+'</div><div id="quick"></div><div id="results"></div>');
  return view('ledger',()=>api('ledger'),a=>{
    const days=new Map(),often=repeats(a);for(const v of a){if(!days.has(v.day))days.set(v.day,[]);days.get(v.day).push(v)}
    $('quick').innerHTML=often.length?'<small class="tip">Quick entries you repeat</small><div class="chiprow">'+often.map((v,i)=>btn('quickEntry',esc(v.note)+' · '+tag(v.amount),'',i)).join('')+'</div>':'';
    $('results').innerHTML=[...days].slice(0,ledgerDays).map(([d,l])=>{
      const sum=on=>php(l.filter(v=>v.status!=='VOID'&&(v.type==='INCOME')===on).reduce((s,v)=>s+v.amount,0)),i=sum(true),e=sum(false);
      return '<section class="dayset"><div class="row"><h2 class="grow">'+dayName(d)+'</h2>'+(i?'<b class="good">+'+money(i)+'</b>':'')+(e?'<b class="bad">−'+money(e)+'</b>':'')+'</div><article>'+l.map(v=>{
        const {desc,log}=entryParts(v.note),mark=v.status==='VOID'?'Voided':v.order&&v.type==='INCOME'?'Surcharge':v.type==='REFUND'?'Refund':'';
        return '<div class="line '+(v.status==='VOID'?'void':'')+'"><div class="grow"><b>'+esc(v.category)+'</b><small>'+esc(desc)+'</small><small>'+v.time.slice(0,5)+' · '+esc(v.method)+(log.length?' · edited':'')+'</small></div><b class="'+(v.type==='INCOME'?'good':'bad')+'">'+(v.type==='INCOME'?'+':'−')+money(v.amount)+'</b>'+(mark?'<small class="mark">'+mark+'</small>':btn('editEntry','Edit','plain',v.id))+'</div>';
      }).join('')+'</article></section>';
    }).join('')+(days.size>ledgerDays?btn('moreDays','Show earlier days','full'):'')||empty('No transactions.');
  },'results');
}
// Máy chủ nối các lần sửa vào cuối mô tả: " [Edited ngày giờ • was: số tiền • phương thức • danh mục • mô tả]".
function entryParts(note){
  const [desc,...log]=String(note).split(/ (?=\[Edited \d{4}-\d\d-\d\d )/);
  return {desc,log};
}
function entryNote(v){
  const {desc,log}=entryParts(v.note);
  return '<p>'+esc(desc)+'</p>'+log.map(s=>{
    const m=s.match(/^\[Edited (\d{4}-\d\d-\d\d) (\d\d:\d\d)\S* • was: ([\d.]+) • ([\s\S]*?)\](?: (\[[^\d]+\d{4}-[\s\S]*\]))?$/);
    return '<small class="was-entry">'+(m?'Edited '+vn(m[1])+' '+m[2]+' · before: '+money(+m[3])+' · '+esc(m[4].replace(/ • /g,' · '))+(m[5]?'<br>'+esc(m[5]):''):esc(s))+'</small>';
  }).join('');
}
function editEntry(id){
  const v=cache.ledger?.find(v=>v.id===id);if(!v)return notice('Refresh the list and try again.');
  const {desc,log}=entryParts(v.note),cats=state.categories[v.type];
  dialog(v.type==='INCOME'?'Edit income':'Edit expense',field('date','Business day',v.day,'type="date" required min="'+shiftDay(state.today,-365)+'" max="'+state.today+'"')+select('cat','Category',cats.includes(v.category)?cats:[v.category,...cats],v.category)+
    amountField('amount','Amount (₱)',v.amount)+field('desc','Description',desc,'maxlength="300" required')+select('via','Method',methods,v.method)+'<p class="muted" id="dayHint"></p>'+(log.length?entryNote(v).replace(/^<p>[^]*?<\/p>/,''):''),'Save changes',async()=>{
    await api('editEntry',{id,category:val('cat'),amount:number('amount'),note:val('desc'),method:val('via'),day:val('date'),oldDay:v.day,old:[v.category,desc,v.amount,v.method]});
    delete cache.ledger;forgetReports();peek='';closeBox();ledger();notice('Entry updated.',null,true);
  });
  $('content').insertAdjacentHTML('beforeend',btn('void','Void this entry','plain bad full',id));
  const hint=()=>{const d=val('date');$('dayHint').textContent=(d&&d!==v.day?'This entry will be listed and counted on '+vn(d)+'. ':'')+(v.day<state.today||d&&d<state.today?'The shift of that past day is closed: its totals and closing slip are recalculated, the counted cash stays the same.':'')};
  $('date').oninput=hint;hint();
}
function entry(type,v={}){
  const id=uuid();
  dialog(type==='INCOME'?'Income':'Expense',field('date','Business day',state.today,'type="date" readonly')+select('cat','Category',state.categories[type],v.category)+
    amountField('amount','Amount (₱)',v.amount)+field('desc','Description',v.note,'maxlength="300" required')+select('via','Method',methods,v.method),'Record',async()=>{
    await api('entry',{id,type,day:val('date'),category:val('cat'),amount:number('amount'),note:val('desc'),method:val('via')});
    delete cache.ledger;forgetReports();closeBox();ledger();
  });
}

/* ---------- Báo cáo ---------- */
const periods={day:'Day',month:'Month',quarter:'Quarter',year:'Year'};
// Ngày đang xem ở mục Ngày. Rỗng nghĩa là ngày bán hàng hiện tại.
let reportDay='';
const shiftDay=(d,n)=>{const v=new Date(d+'T00:00:00Z');v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10)};
function dayPicker(){
  const d=reportDay||state.today;
  $('dayPick').innerHTML=period!=='day'?'':`<div class="row daypick"><button type="button" data-act="reportDay" data-val="${shiftDay(d,-1)}" aria-label="Previous day">‹</button><input type="date" id="reportDate" aria-label="Choose the report day" value="${d}" max="${state.today}" min="2000-01-01"><button type="button" data-act="reportDay" data-val="${shiftDay(d,1)}" aria-label="Next day" ${reportDay?'':'disabled'}>›</button>${reportDay?btn('reportDay','Today'):''}</div>`;
  // iOS báo change ngay khi lăn bánh xe ngày, nên đợi dừng tay rồi mới tải.
  let wait;if($('reportDate'))$('reportDate').onchange=()=>{clearTimeout(wait);const el=$('reportDate');wait=setTimeout(()=>{if(!el.isConnected)return;if(!el.value)el.value=reportDay||state.today;else if(el.value!==(reportDay||state.today))openDay(el.value)},350)};
}
function openDay(d){
  if(d>state.today){notice('Only days up to the current business day are available.');d=''}
  reportDay=d===state.today?'':d;drawReport();
}
function drawReport(){
  nav++;
  if(!$('reportBody')){calOpen=false;show('<h1>Reports</h1><div class="segment" id="periods"></div><div id="dayPick"></div><div id="cashTools"></div><div id="reportBody"></div>')}
  $('periods').innerHTML=Object.entries(periods).map(([k,v])=>btn('period',v,period===k?'active':'',k)).join('');
  pills();dayPicker();cashTools();
  report=null;const key=period,day=key==='day'?reportDay:'';
  return view('report.'+key+(day&&'.'+day),()=>loadReport(key,day),reportHTML,'reportBody');
}
async function pastReport(day){
  const r=await api('report',{period:'day',day});
  if(r.label!==day)throw Error('The register cannot open earlier days yet. Try again in a few minutes.');
  return {...r,past:true};
}
// Số dư tải riêng: nếu phần này lỗi thì báo cáo vẫn hiện bình thường.
async function loadReport(key,day){
  if(day)return pastReport(day);
  if(key!=='day')return api('report',{period:key});
  const [r,b]=await Promise.all([api('report',{period:key}),api('balances').catch(e=>{if(expired(e))throw e;return null})]);
  return {...r,balances:b&&b.day===r.label?b.values:null,fix:b&&b.day===r.label?b.fix:undefined,auto:!!b?.auto};
}
/* ---------- Phiếu chốt và lịch lệch tiền trong báo cáo ---------- */
let calOpen=false,calMonth='',calPick='';
function cashTools(){
  const box=$('cashTools');if(period!=='day'&&period!=='month'){box.innerHTML='';calOpen=false;return}
  if(!box.firstChild)box.innerHTML='<div class="row cashrow">'+btn('slip',icon(1)+'Closing slip','grow')+'<button type="button" class="grow" data-act="cal" aria-controls="cal">'+icon(10)+'<span>Cash calendar</span></button></div><article class="cal" id="cal" hidden></article>';
  box.querySelector('[data-act=slip]').dataset.val=reportDay;box.querySelector('[data-act=cal]').setAttribute('aria-expanded',calOpen);box.querySelector('[data-act=cal]').classList.toggle('active',calOpen);
}
function toggleCal(){
  const box=$('cal');calOpen=!calOpen;cashTools();
  if(!calOpen){const done=()=>{if(!calOpen)box.hidden=true};if(calm.matches)return done();box.animate([{height:box.offsetHeight+'px',opacity:1},{height:0,opacity:0,paddingTop:0,paddingBottom:0,marginBottom:0}],{duration:220,easing:'ease-in'}).onfinish=done;return}
  calMonth=(reportDay||state.today).slice(0,7);calPick='';box.hidden=false;drawCal();
}
// Số tiền viết gọn cho vừa ô lịch và nút ghi nhanh. Số đầy đủ nằm ở dòng chi tiết.
const tag=v=>'₱'+(v>=1e4?(v/1000).toLocaleString('en-PH',{maximumFractionDigits:1})+'k':v.toLocaleString('en-PH',{maximumFractionDigits:v>=100?0:2}));
const signed=(v,f)=>(v<0?'−':v>0?'+':'')+f(Math.abs(v));
async function drawCal(){
  const m=calMonth,key='report.gaps.'+m,box=$('cal');if(!cache[key])box.innerHTML='<div class="sk"><i></i><i></i><i></i><i></i></div>';
  let days;try{days=cache[key]||(cache[key]=await api('gaps',{month:m}))}catch(e){if(expired(e))return fail(e);if(box.isConnected)box.innerHTML='<p class="bad">'+esc(plain(e))+'</p>';return}
  if(!box.isConnected||m!==calMonth||!calOpen)return;
  const [y,mo]=m.split('-').map(Number),n=new Date(Date.UTC(y,mo,0)).getUTCDate(),lead=(new Date(Date.UTC(y,mo-1,1)).getUTCDay()+6)%7,all=Object.values(days).filter(v=>v.gap!==null&&!v.auto),less=all.filter(v=>v.gap<0),more=all.filter(v=>v.gap>0),sum=a=>php(a.reduce((s,v)=>s+v.gap,0));
  const move=(d,t,x)=>'<button type="button" data-act="calMove" data-val="'+d+'" aria-label="'+t+'" '+(x?'disabled':'')+'>'+(d<0?'‹':'›')+'</button>',v=days[calPick];
  box.innerHTML='<div class="row"><h3 class="grow">Cash, '+pad(mo)+'/'+y+'</h3>'+move(-1,'Previous month')+move(1,'Next month',m>=state.today.slice(0,7))+'</div>'+
    '<div class="calsum"><span class="same">Match '+(all.length-less.length-more.length)+'</span><span class="less">Short '+less.length+(less.length?' · '+signed(sum(less),tag):'')+'</span><span class="more">Over '+more.length+(more.length?' · '+signed(sum(more),tag):'')+'</span></div>'+
    '<div class="days">'+['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>'<small>'+d+'</small>').join('')+'<i></i>'.repeat(lead)+Array.from({length:n},(_,i)=>{
      const d=m+'-'+pad(i+1),v=days[d],g=v?.gap;return '<button type="button" data-act="calDay" data-val="'+d+'" class="'+(!v||g===null?'none':g<0?'less':g>0?'more':'same')+(d===calPick?' active':'')+'" '+(v?'':'disabled')+'><b>'+(i+1)+'</b><span>'+(!v?'':v.auto?'auto':g===null?'?':g?signed(g,tag):'✓')+'</span></button>'}).join('')+'</div>'+
    '<div class="calsay">'+(v?'<b>'+vn(calPick)+'</b>'+(v.counted===null?'':pair(v.auto?'Closing, calculated':'Counted',money(v.counted)))+(v.need===null?'<small>The opening cash was not entered, so there is nothing to compare.</small>':pair('Expected',money(v.need)))+(v.auto?'<small>The shift closed by itself, so the cash was not counted.</small>':'')+(v.gap===null?'':pair('Cash difference',v.gap?signed(v.gap,money):'Matches',v.gap?'bad':'good'))+(v.why?'<p>'+esc(v.why)+'</p>':'')+'<div class="row">'+btn('slip','See slip','grow',calPick)+btn('reportDay','Day report','grow',calPick)+'</div>':'<small>Tap a day for details.</small>')+'</div>';
}
/* ---------- Biểu đồ trong báo cáo ---------- */
// Tính từ các dòng bán hàng có sẵn trong báo cáo, tổng các cột bằng doanh số POS gốc. Không gọi thêm máy chủ.
const pad=n=>String(n).padStart(2,'0'),graphText={hour:h=>pad(h)+':00',span:h=>pad(h)+':00–'+pad((h+1)%24)+':00',mo:i=>['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i],month:i=>graphText.mo(i)};
function salesBars(r){
  const sold=r.rows.filter(v=>v[2]==='Sales'&&Number.isFinite(v[5])),sum=new Map();if(!sold.length||!sold.some(v=>v[5]>0))return null;
  const day=s=>Number(s.slice(8,10)),utc=s=>Date.UTC(+s.slice(0,4),s.slice(5,7)-1,day(s)),dm=t=>{const d=new Date(t);return pad(d.getUTCDate())+'/'+pad(d.getUTCMonth()+1)};
  // Ngày bán hàng kéo qua nửa đêm, nên giờ sau 0h xếp sau 23h.
  let at,name,full,title,from=0,to;
  if(period==='day'){at=v=>(Number(v[1].slice(0,2))+19)%24;name=i=>graphText.hour((i+5)%24);full=i=>graphText.span((i+5)%24);title='Sales orders by hour'}
  else if(period==='month'){at=v=>day(v[0])-1;name=i=>String(i+1);full=i=>pad(i+1)+'/'+r.label.slice(5,7);title='Sales orders by day';to=(r.label===state.today.slice(0,7)?day(state.today):new Date(Date.UTC(+r.label.slice(0,4),+r.label.slice(5,7),0)).getUTCDate())-1}
  else if(period==='quarter'){const start=Date.UTC(+r.label.slice(0,4),(r.label.slice(-1)-1)*3,1);at=v=>Math.floor((utc(v[0])-start)/6048e5);name=i=>dm(start+i*6048e5);full=i=>'Week of '+dm(start+i*6048e5);title='Sales orders by week'}
  else{at=v=>Number(v[0].slice(5,7))-1;name=graphText.mo;full=graphText.month;title='Sales orders by month'}
  for(const v of sold){const i=at(v);if(!(i>=0))return null;const s=sum.get(i)||[0,0];s[0]+=v[5];s[1]++;sum.set(i,s)}
  if(period==='day')from=Math.min(...sum.keys());to=Math.max(to||0,...sum.keys());
  return {title,bars:Array.from({length:to-from+1},(_,k)=>{const i=k+from,[amount,n]=sum.get(i)||[0,0];return {name:name(i),full:full(i),amount,n}})};
}
let bars=null;
function graph(r){
  bars=salesBars(r);if(!bars)return '';
  const a=bars.bars,max=Math.max(...a.map(v=>v.amount)),step=Math.ceil(a.length/7),paid=r.cash+r.bank,cash=Math.round(r.cash/paid*100),old=$('reportBody').querySelector('.graph');
  return '<article class="graph '+(old?'still':'')+'"><h3>'+bars.title+'</h3><p class="say"></p><div class="plot">'+a.map((v,i)=>'<button type="button" aria-label="'+v.full+': '+money(v.amount)+'"><i style="height:'+(v.amount>0?Math.max(2,v.amount/max*100):0)+'%;--n:'+i+'"></i></button>').join('')+'</div><div class="axis" aria-hidden="true">'+a.map((v,i)=>'<span>'+(i%step?'':v.name)+'</span>').join('')+'</div>'+
    (r.cash>=0&&r.bank>=0&&paid>0?'<div class="split" aria-hidden="true">'+(r.cash?'<i class="cash" style="flex:'+r.cash/paid+'"></i>':'')+(r.bank?'<i class="bank" style="flex:'+r.bank/paid+'"></i>':'')+'</div><div class="keys"><span class="cash">Cash '+cash+'%</span><span class="bank">Transfer '+(100-cash)+'%</span></div>':'')+'</article>';
}
// Chạm hoặc rê ngang qua các cột để xem từng mốc. Buông chuột ra thì về mốc cao nhất.
function watchGraph(){
  const plot=$('reportBody').querySelector('.plot');if(!plot)return;
  const a=bars.bars,top=a.reduce((m,v,i)=>v.amount>a[m].amount?i:m,0);
  const say=i=>{const v=a[i],n=v.n;[...plot.children].forEach((b,j)=>b.classList.toggle('on',i===j));plot.parentNode.querySelector('.say').innerHTML='<small>'+(i===top?'Highest: ':'')+v.full+'</small><b>'+money(v.amount)+'</b> · '+n+(n===1?' order':' orders')};
  const point=e=>{const r=plot.getBoundingClientRect();say(Math.max(0,Math.min(a.length-1,Math.floor((e.clientX-r.left)/r.width*a.length))))};
  plot.onpointerdown=plot.onpointermove=point;plot.onpointerleave=e=>{if(e.pointerType==='mouse')say(top)};
  [...plot.children].forEach((b,i)=>b.onfocus=()=>{if(b.matches(':focus-visible'))say(i)});say(top);
}
function reportHTML(r){
  report=r;const max=Math.max(Math.abs(r.income),r.expense,1),n=r.past?0:queue().length;
  const title=period==='day'?vn(r.label):period==='quarter'?r.label.replace(/(\d+) Q(\d)/,'Quarter $2 / $1'):period==='month'?r.label.split('-').reverse().join('/'):r.label;
  $('reportBody').innerHTML=(n?'<article class="bad"><b>Not including '+n+' order(s) waiting to save.</b></article>':'')+'<h2>'+title+'</h2><div class="metrics"><article class="lead"><small>Total sales</small><strong>'+money(r.sales)+'</strong></article>'+
    [['Total income',money(r.income)],['Expenses',money(r.expense)],['Net cash flow',money(r.net)],['Paid receipts',r.count],['Unpaid this period',money(r.unpaid)],['Total outstanding',money(r.allUnpaid)]].map(([a,b])=>'<article><small>'+a+'</small><strong>'+b+'</strong></article>').join('')+
    '</div>'+graph(r)+'<article>'+[['Total income',r.income],['Expenses',r.expense]].map(([a,b],i)=>pair(a,money(b))+'<div class="meter"><i style="width:'+Math.abs(b)/max*100+'%;background:'+(i||b<0?'var(--deep)':'var(--brand)')+'"></i></div>').join('')+
    '</article><article>'+[['Gross POS sales',r.gross],['POS surcharges',r.extra],['Outside POS sales',r.outside],['Other income',r.other-r.extra-r.outside],['Refund',r.refund],['Cash sales',r.cash],['Transfer sales',r.bank]].map(([a,b])=>pair(a,money(b))).join('')+
    '</article>'+balancePanel(r)+'<div class="row">'+sheetLink()+btn('csv','Export CSV','primary grow')+'</div>';
  watchGraph();
}
// Báo cáo chỉ nhập tiền đầu ngày. Tiền cuối ngày được điền lúc chốt ca.
function balancePanel(r){
  const head='<h2>Cash count</h2>';
  if(period!=='day')return '';
  if(r.past&&(!r.balances||r.balances[0]===null&&r.balances[2]===null))return head+'<article><small>No cash count was saved for this day.</small></article>';
  if(!r.balances)return head+'<article><small>The cash count could not be loaded. Reopen Reports to try again.</small></article>';
  const a=r.balances,show=v=>v===null?'—':money(v),live=!r.past&&!shut();
  return head+(live?'<small>Enter the opening cash here. After saving, you can correct it once that day. The closing cash is filled in when you close the shift, or calculated if the shift closes by itself at 2 AM.</small>':'')+[0].map(k=>
    '<article>'+(a[k]===null&&live?'<div class="row"><span class="grow">Opening</span>'+btn('enterBalance','Enter amount','',k)+'</div>':pair('Opening',show(a[k]))+(r.fix?'<small class="fixed">Corrected at '+esc(r.fix.at)+', was '+money(r.fix.from)+'</small>':live&&r.fix===null?btn('fixBalance','Correct opening cash (1 time)','full'):''))+pair('Cash in − out this shift',show(a[k+4]))+pair('Expected closing',show(a[k+6]))+
      pair(r.auto?'Closing, calculated':'Actual closing',a[k+2]===null&&live?'<small>Filled when closing</small>':show(a[k+2]))+pair('Difference',r.auto?'Not counted':a[k+8]?signed(a[k+8],money):a[k+8]===0?'Matches':'—',a[k+8]?'bad':'')+(r.auto?'<small>'+(a[k+2]===null?'This shift closed by itself. The closing cash could not be calculated, check the opening cash.':'This shift closed by itself, so the closing cash is opening + cash in − cash out. Nobody counted it.')+'</small>':'')+'</article>').join('');
}
function enterBalance(){
  const index=0,day=report.label,label='Opening cash';
  dialog(label,amountField('saldo','Amount (₱) · '+vn(day))+'<p>After saving, you can correct this amount only once today.</p>','Check and save',async()=>{
    const amount=number('saldo');
    if(!Number.isFinite(amount)||amount<0||amount>=1e12)throw Error('Enter an amount of 0 or more, with up to 2 decimals.');
    if(!await ask(label+' · '+vn(day)+'\n'+money(amount)+'\nSave this amount?','Save'))return;
    await api('balance',{day,index,amount});forgetReports();closeBox();drawReport();
  });
}
// Tiền đầu ngày nhập nhầm: sửa được đúng một lần mỗi ngày bán hàng, số cũ vẫn được ghi lại.
function fixBalance(){
  const day=report.label,old=report.balances[0];
  dialog('Correct opening cash',pair('Saved now',money(old))+amountField('saldo','Correct amount (₱) · '+vn(day))+'<p>This can be done only once today. The first amount stays on record.</p>','Check and save',async()=>{
    const amount=number('saldo');
    if(!Number.isFinite(amount)||amount<0||amount>=1e12)throw Error('Enter an amount of 0 or more, with up to 2 decimals.');
    if(amount===old)throw Error('This is the same amount. Enter the correct one.');
    if(!await ask('Opening cash · '+vn(day)+'\n'+money(old)+' → '+money(amount)+'\nYou cannot correct it again today.','Save'))return;
    await api('fixOpening',{day,old,amount});forgetReports();closeBox();drawReport();notice('Opening cash corrected.',null,true);
  });
}
async function csv(){
  if(!report)throw Error('Wait for the report to load.');
  const rows=[['Day','Time','Type','Details','Method','Amount (PHP)','Notes','Reference ID'],...report.rows];
  const text='\uFEFF'+rows.map(row=>row.map(v=>{const safe=typeof v==='string'&&/^[\s\x00-\x1f]*[=+@\-]/.test(v)?"'"+v:v;return '"'+String(safe).replace(/"/g,'""')+'"'}).join(',')).join('\r\n');
  const name='OTR-'+report.label+'.csv',file=new File([text],name,{type:'text/csv'});
  if(ios&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')throw e}return}
  const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(file);document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

/* ---------- Cài đặt ---------- */
function settings(){
  const c=state.settings;
  dialog('Settings',field('name','Store name',c.name,'maxlength="60" required')+field('logo','Logo (URL HTTPS)',c.logo,'type="url" maxlength="400"')+field('address','Address',c.address,'maxlength="160"')+field('phone','Phone',c.phone,'maxlength="30"')+
    field('footer','Receipt footer',c.footer,'maxlength="160" required')+select('width','Paper width (mm)',['58','80'],c.width),'Save settings',async()=>{
      state.settings=await api('settings',Object.fromEntries(['name','logo','address','phone','footer','width'].map(k=>[k,val(k)])));
      saveState();$('shop').textContent=state.settings.name;closeBox();notice('Settings saved.',null,true);
    });
  $('content').insertAdjacentHTML('beforeend','<button type="button" class="devrow full" data-act="devices"><span class="grow"><b>Devices</b><small>Last used, unsent orders, app version</small></span><span aria-hidden="true">›</span></button>'+themeRow()+'<div class="quick">'+btn('pin','Change PIN')+btn('hide','Lock')+(canInstall()?btn('install','Install app'):'')+'</div>'+sheetLink()+'<p><small>On The Rocks POS '+VERSION+'</small></p>');
  if(shut()){const f=$('content').querySelector('form');f.inert=true;f.lastElementChild.remove()}
  pills();
}
function newPin(){
  const attrs='type="password" inputmode="numeric" autocomplete="off" pattern="[0-9]{6}" maxlength="6" required';
  dialog('Change PIN',field('old','Current PIN','',attrs)+field('next','New PIN (6 digits)','',attrs)+field('again','Confirm new PIN','',attrs),'Change and lock',async()=>{
    if(val('next')!==val('again'))throw Error('PINs do not match.');
    await rpc('changePin',auth.token,val('old'),val('next'));lockLocal('PIN changed.');
  });
}

/* ---------- Máy đang dùng ---------- */
// Mỗi máy tự báo tên, phiên bản và số đơn chưa gửi: lúc mở app, khi số đơn chờ đổi, và 5 phút một lần khi app đang mở.
let mine=load('device'),told='',toldAt=0,tellTimer=0,tellAt=0,devs=[];
const kind=()=>/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'iPad':/Android/.test(navigator.userAgent)?'Android':'Computer';
if(!mine||!mine.id){mine={id:uuid(),name:kind()};store('device',mine)}
async function beat(){
  if(!auth||!state||document.hidden||!navigator.onLine)return;
  const q=queue(),token=auth.token,info={id:mine.id,n:mine.name,v:VERSION,q:q.length,b:q.filter(j=>j.error).length},key=token+JSON.stringify(info);
  if(key===told&&Date.now()-toldAt<280000)return;
  told=key;toldAt=Date.now();
  // Máy này bị đăng xuất từ máy khác thì về màn hình PIN. Đơn chưa gửi vẫn nằm trên máy.
  try{await rpc('beat',token,info)}catch(e){told='';if(auth?.token===token&&expired(e)){if(busy)tell(2000);else fail(e)}}
}
// Bán hàng liên tục thì đơn chờ đổi liên tục, nên gom lại 20 giây mới báo một lần.
function tell(wait=20000){const at=Date.now()+wait;if(tellTimer&&tellAt<=at)return;clearTimeout(tellTimer);tellAt=at;tellTimer=setTimeout(()=>{tellTimer=0;beat()},wait)}
setInterval(beat,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tell(1500)});
async function devices(){
  told='';await beat();if(!auth)return;
  const [r,sw]=await Promise.all([rpc('devices',auth.token),fetch('sw.js',{cache:'no-store'}).then(v=>v.text()).catch(()=>'')]);
  const last='v'+(/-(\d+\.\d+\.\d+)-/.exec(sw)||['',VERSION.slice(1)])[1],on=r.list.filter(v=>v.on),off=r.list.filter(v=>!v.on).slice(0,10);devs=r.list;
  const ago=t=>{const m=Math.max(0,Math.floor((r.now-t)/60000));return m<2?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h ago':Math.floor(m/1440)+(m<2880?' day ago':' days ago')};
  const card=v=>'<article class="dev '+(v.on?'':'off')+'"><div class="row"><div class="grow"><b>'+esc(v.name||'Device without the update')+'</b><small>'+(v.at?ago(v.at):'')+(v.v?' · '+esc(v.v):'')+'</small></div>'+(v.me?btn('nameDevice','Rename','plain'):v.on?btn('kick','Sign out','plain bad',v.id):'')+'</div>'+
    (v.me||v.q||v.v!==last?'<div class="chipsline">'+(v.me?'<span class="badge good">This device</span>':'')+(v.q?'<span class="badge bad">'+v.q+(v.q===1?' order':' orders')+' not sent'+'</span>':'')+(v.bad?'<span class="badge bad">'+v.bad+' to check'+'</span>':'')+(v.v!==last?'<span class="badge warn">Needs update</span>':'')+'</div>':'')+'</article>';
  dialog('Devices','<p class="muted">'+'Up to '+r.max+' devices at once. Signed in: '+on.length+'.'+'</p>'+on.map(card).join('')+(off.length?'<h3>Signed out in the last 7 days</h3>'+off.map(card).join(''):'')+'<small>When a device is not open, these are the figures it last reported.</small>');
}
async function kick(id){
  const v=devs.find(v=>v.id===id);if(!v||!await ask('Sign out '+(v.name||'this device')+'?\nIt will have to enter the PIN again.'+(v.q?' Its '+v.q+' unsent order'+(v.q>1?'s stay':' stays')+' on that device and will be sent after the next sign-in.':v.v?'':' Any unsent orders stay on that device.'),'Sign out',true))return;
  await rpc('kick',auth.token,id);await devices();notice('Signed out.',null,true);
}
function nameDevice(){
  dialog('Device name',field('devName','Device name',mine.name,'maxlength="24" required placeholder="For example: Counter iPad"'),'Save name',async()=>{mine.name=val('devName')||kind();store('device',mine);await devices()});
}

/* ---------- Đơn đang làm ---------- */
// Máy chủ giữ danh sách và dấu tích, mọi máy cùng thấy. Đơn vừa bấm trên máy này hiện ngay, dấu tích bấm lúc mất mạng được giữ lại và gửi sau.
let board=null,seen=null,leaving='',drawnBoard='',watching=false,again=false,ticking=false,watchAt=0;
const ticks=()=>load('ticks')||{};
// Phải giống itemSign_ trong app-gateway.gs.
function itemSign(items){
  let h=0;for(const c of items.map(v=>v.id+'|'+(v.pref||'Iced')+'|'+Number(v.qty)).sort().join())h=(h*31+c.charCodeAt(0))%4294967296;
  return h.toString(36).padStart(7,'0').slice(-4);
}
const saveBoard=()=>store('board',board);
const card=(o,at)=>({id:o.id,no:o.no||'',type:o.type,customer:o.customer||'',at,items:o.items.map(v=>({id:v.id,name:v.name,qty:v.qty,pref:v.pref||''})),sign:itemSign(o.items)});
// Đơn máy này vừa lưu xong: đưa vào bảng ngay, không đợi lần tải sau.
function place(o,at){
  if(!board||!o||!o.items?.length||(o.actualDay||o.day)!==board.day&&o.day!==board.day){making();watchBoard(true);return}
  const old=[...board.open,...board.done].find(v=>v.id===o.id),c=card(o,old?.at||at||Date.now()),same=old&&old.sign===c.sign&&board.done.some(v=>v.id===o.id);
  if(!old)board.total++;
  for(const k of ['open','done'])board[k]=board[k].filter(v=>v.id!==o.id);
  if(o.status==='PAID'||o.status==='UNPAID'){if(same)board.done.unshift(c);else board.open.push(old&&old.sign!==c.sign?{...c,changed:true}:{...c,changed:old?.changed})}
  saveBoard();making();watchBoard(true);
}
function tickets(){
  const all=new Map(),want=ticks();
  for(const o of board?.open||[])all.set(o.id,{...o,made:false});
  for(const o of board?.done||[])all.set(o.id,{...o,made:true});
  for(const j of queue())if(!all.has(j.data.id))all.set(j.data.id,{...card(j.data,j.at),made:false});
  for(const o of all.values()){const t=want[o.id];if(t&&t.sign===o.sign)o.made=t.done}
  return [...all.values()].sort((a,b)=>a.at-b.at);
}
const minutes=at=>Math.max(0,Math.floor((Date.now()+(auth?.offset||0)-at)/60000));
// Vòng chờ quanh dấu tích đầy dần trong 10 phút: xanh, vàng từ 5 phút, đỏ từ 10 phút.
const LATE=[5,10],ring=at=>{const m=minutes(at);return `--p:${Math.max(.04,Math.min(1,m/LATE[1]))};--w:${m<LATE[0]?'#2f8f5b':m<LATE[1]?'#e39a1f':'#d0402f'}`};
const waited=at=>{const m=minutes(at);return m<1?'Just now':m<60?m+' min':Math.floor(m/60)+' h '+m%60+' min'};
const shortNo=o=>o.no?'#'+esc(o.no.split('-').pop()):'New';
const tickMark='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg>';
function making(){
  const box=$('making');if(!box||!state||leaving||shut())return;
  const all=tickets(),open=all.filter(o=>!o.made),done=all.filter(o=>o.made).reverse(),shown=box.querySelector('details')?.open,extra=Math.max(0,(board?.doneCount||0)-(board?.done.length||0));
  const html='<div class="row"><h2 class="grow">In progress</h2><span class="count">'+open.length+'</span></div>'+
    (open.length?'<div class="jobs">'+open.map(o=>`<article class="job ${seen&&!seen.has(o.id)?'fresh':''} ${minutes(o.at)>=LATE[1]?'late':''}" style="${ring(o.at)}" data-job="${esc(o.id)}"><div class="grow"><div class="top"><b>${shortNo(o)}</b><small>${esc(o.type)}</small><small class="wait">${waited(o.at)}</small></div>${o.customer?'<div class="who">'+esc(o.customer)+'</div>':''}${o.changed?'<span class="badge">Order changed</span>':''}<ul>${o.items.map(v=>`<li><b>${Number(v.qty)}</b><span>${esc(v.name)}${v.pref&&v.pref!=='Iced'?'<small>'+esc(v.pref)+'</small>':''}</span></li>`).join('')}</ul></div><button type="button" class="tick" data-act="madeIt" data-val="${esc(o.id)}" aria-label="Mark order ${shortNo(o)} done">${tickMark}</button></article>`).join('')+'</div>':
      board||cache.orders?'<div class="free"><b>No orders waiting</b><small>New orders appear here as soon as they are saved or paid.</small></div>':'<div class="free"><small>Loading orders…</small></div>')+
    (done.length?'<details '+(shown?'open':'')+'><summary>Done today · '+(done.length+extra)+' <span aria-hidden="true">›</span></summary>'+done.slice(0,12).map(o=>`<div class="was"><b>${shortNo(o)}</b><span>${o.customer?esc(o.customer)+' · ':''}${o.items.map(v=>Number(v.qty)+' '+esc(v.name)).join(', ')}</span>${btn('remake','Reopen','plain',o.id)}</div>`).join('')+'</details>':'');
  if(html===drawnBoard&&box.firstChild)return;
  drawnBoard=html;box.innerHTML=html;seen=new Set(all.map(o=>o.id));
}
function markJob(id,done){
  const o=tickets().find(v=>v.id===id);if(!o||o.made===done||leaving)return;
  store('ticks',{...ticks(),[id]:{sign:o.sign,done,at:Date.now()}});sendTicks();
  if(!done){$('toast').hidden=true;making();return}
  navigator.vibrate?.(12);
  const el=document.querySelector(`[data-job="${CSS.escape(id)}"]`),end=()=>{leaving='';making()};
  if(el&&!calm.matches){
    leaving=id;el.classList.add('made');
    setTimeout(()=>{if(!el.isConnected)return end();const h=el.offsetHeight,a=el.animate([{height:h+'px',opacity:1,transform:'none'},{height:h+'px',opacity:0,transform:'translateX(36px)',offset:.55},{height:0,opacity:0,paddingTop:0,paddingBottom:0,marginBottom:'-12px',transform:'translateX(36px)'}],{duration:340,easing:'cubic-bezier(.3,0,.2,1)',fill:'forwards'});a.onfinish=a.oncancel=end},340);
  }else end();
  notice('Order '+(o.no?'#'+o.no.split('-').pop():'')+' done',{text:'Undo',run:()=>{$('toast').hidden=true;leaving='';markJob(id,false)}},true);clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,6000);
}
// Gửi dấu tích ở nền, không chặn màn hình. Lỗi mạng thì giữ lại, lần sau gửi tiếp.
async function sendTicks(){
  if(ticking||!auth||!state||shut())return;ticking=true;
  try{
    for(;;){
      const all=ticks(),old=Object.keys(all).filter(k=>Date.now()-all[k].at>864e5);
      if(old.length){for(const k of old)delete all[k];store('ticks',all)}
      const id=Object.keys(all).find(k=>!all[k].sent);if(!id)break;
      const t=all[id];await api('made',{id,sign:t.sign,done:t.done});
      const now=ticks();if(now[id]&&now[id].at===t.at){now[id].sent=true;store('ticks',now)}
    }
    watchBoard(true);
  }catch(e){if(expired(e)&&state)fail(e)}
  finally{ticking=false}
}
// Hỏi máy chủ có gì mới không. Câu hỏi này rất nhẹ, chỉ tải lại danh sách khi có thay đổi.
async function watchBoard(now=false){
  if(watching&&now)again=true;
  if(!auth||!state||shut()||watching||document.hidden||!now&&Date.now()-watchAt<4000)return;
  const active=state;watching=true;again=false;watchAt=Date.now();
  try{
    if(!now&&board?.rev&&await rpc('pulse',board.rev))return;
    const sent=Object.entries(ticks()).filter(([,t])=>t.sent).map(([k,t])=>[k,t.at]),v=await api('making');if(state!==active||again)return; // có đơn mới chen vào giữa thì bỏ kết quả cũ, tải lại
    // Dấu tích đã gửi trước lần tải này thì máy chủ đã có, bỏ bản tạm trên máy.
    const left=ticks();for(const [k,at] of sent)if(left[k]?.at===at)delete left[k];store('ticks',Object.keys(left).length?left:null);
    board=v;saveBoard();today();making();
  }catch(e){if(state===active&&expired(e))fail(e)}
  finally{watching=false;if(again&&state)watchBoard(true)}
}
setInterval(()=>{if(!state||document.hidden)return;if(shut()){if(Date.now()-shutAt>120000&&!busy&&!$('modal').open)refreshShut();return}if(!selling&&tab===0){making();watchBoard()}if(Object.values(ticks()).some(t=>!t.sent))sendTicks()},15000);

/* ---------- Hôm nay ---------- */
// Dùng lại danh sách hóa đơn đã tải sẵn. Doanh thu được che, chỉ hỏi máy chủ khi có người chạm vào.
let todayOrders=null,peek='';
function today(){
  const box=$('today');if(!box||!state)return;
  todayOrders=cache.orders||todayOrders;const r=todayOrders,own=r&&r.day===state.today;
  const n=board&&board.day===state.today?board.total:own?(r.pages>1?r.list.length*(r.pages-1)+'+':r.list.length):'–';
  const when=shut()&&!state.closed.same?vn(state.closed.day).slice(0,5):'today';
  box.innerHTML='<article><small>Orders '+when+'</small><strong>'+n+'</strong></article>'+btn('peek','<small>Sales '+when+'</small><strong>'+(peek&&peek!=='wait'?peek:'<span class="hush '+(peek?'wait':'')+'"><i></i><i></i><i></i><i></i></span>')+'</strong>');
  box.querySelector('[data-act=peek]').setAttribute('aria-label',peek&&peek!=='wait'?'Sales '+peek+'. Tap to hide':'Sales. Tap to show');
}
function showSales(){
  if(peek){if(peek!=='wait'){peek='';today()}return}
  const active=state,id=nav;peek='wait';today();
  // Không trả promise về run(): màn hình bán hàng không bị khóa trong lúc chờ.
  (cache['report.day']&&Date.now()-reportAt<60000?Promise.resolve(cache['report.day']):api('report',{period:'day'})).then(r=>{if(state!==active)return;cache['report.day']=r;reportAt=Date.now();if(id===nav)peek=money(r.sales)})
    .catch(e=>{if(state!==active)return;if(id===nav)peek='';if(expired(e))fail(e);else notice(plain(e))}).finally(()=>{if(state===active)today()});
}

/* ---------- Vuốt: bỏ món khỏi giỏ, kéo xuống để đóng ---------- */
let drag=null,swiped=-1e9;
const sheetCart=matchMedia('(max-width:739px),(max-height:559px)'),sheetBox=matchMedia('(max-width:600px)');
document.addEventListener('pointerdown',e=>{
  if(drag||busy||!e.isPrimary||e.button)return;
  const t=e.target,item=t.closest('#cart .item');let el=null,kind='item';
  if(item&&!attempt&&!t.closest('.step'))el=item;
  else if(!t.closest('button,input,select,a')){
    kind='sheet';
    if(sheetCart.matches&&(t.closest('#cart>.row:first-child')||t.id==='cart')&&$('cart').classList.contains('open'))el=$('cart');
    else if(sheetBox.matches&&(t.closest('#content>.row:first-child')||t.id==='modal')&&$('modal').open)el=$('modal');
    if(el&&e.clientY-el.getBoundingClientRect().top>80)el=null;
    if(el&&e.clientY<el.getBoundingClientRect().top)el=null;
  }
  if(el)drag={el,kind,id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,d:0,live:false};
});
document.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const {el,kind}=drag,dx=e.clientX-drag.x,dy=e.clientY-drag.y,item=kind==='item';
  if(!drag.live){
    if(!(item?dx<-8&&-dx>Math.abs(dy):dy>6&&dy>Math.abs(dx)))return;
    drag.live=true;try{el.setPointerCapture(e.pointerId)}catch{}el.classList.add('drag');if(item)el.classList.add('swipes');
  }
  drag.d=item?Math.min(0,dx):Math.max(0,dy);el.style.transform=item?`translateX(${drag.d}px)`:`translateY(${drag.d}px)`;
});
function endDrag(e){
  if(!drag||e.pointerId!==drag.id)return;
  const {el,kind,d,t,live}=drag;drag=null;if(!live)return;
  swiped=e.timeStamp;el.classList.remove('drag');
  const far=Math.abs(d),gone=e.type==='pointerup'&&!busy&&el.isConnected&&(far>95||far>30&&far/(e.timeStamp-t)>.6);
  if(kind==='item'){
    if(!gone){el.style.transform='';return}
    const owner=cart,v=cart.items[[...el.parentNode.children].indexOf(el)];if(!v||attempt){el.style.transform='';return}
    el.style.transform='translateX(calc(-100% - 40px))';setTimeout(()=>dropLine(owner,v,el.offsetHeight),180);
  }else if(!gone){el.style.transform='';el.animate([{transform:`translateY(${d}px)`},{transform:'none'}],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'})}
  else if(el.id==='cart'){void el.offsetWidth;el.style.transform='';el.classList.remove('open')}
  else{const done=()=>{el.style.transform='';if(!busy)closeBox()};el.animate([{transform:`translateY(${d}px)`},{transform:'translateY(100%)'}],{duration:180,easing:'ease-in'}).onfinish=done}
}
document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
// Nhả tay sau khi vuốt không được tính là một lần chạm.
document.addEventListener('click',e=>{if(e.timeStamp-swiped<60){e.stopPropagation();e.preventDefault()}},true);
function dropLine(owner,v,h){
  const i=cart.items.indexOf(v);if(cart!==owner||attempt||busy||i<0){if(selling)drawCart();return}
  cart.items.splice(i,1);changed();
  [...$('cart').querySelectorAll('.item')].slice(i).forEach(el=>el.animate([{transform:`translateY(${h}px)`},{transform:'none'}],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'}));
  notice('Removed '+v.name,{text:'Undo',run:()=>{
    $('toast').hidden=true;if(cart!==owner||attempt||busy||!selling)return;
    const same=cart.items.find(k=>k.id===v.id&&(k.pref||'')===(v.pref||''));
    if(same)same.qty=Math.min(999,same.qty+v.qty);else cart.items.splice(i,0,v);changed();
  }},true);
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,5000);
}

/* ---------- Kéo xuống để tải lại ---------- */
// Viền đầu trang giãn theo tay kéo. Chỉ khi trang đang ở trên cùng và không ở màn chọn món.
const pull=document.createElement('div');pull.id='pull';pull.innerHTML='<svg width="100%" height="130" aria-hidden="true"><path/></svg><b><i></i><i></i><i></i></b>';
let depth=0,spring=0,grip=null,pulling=false;
function stretch(d){
  depth=d;
  if(d<=0){pull.remove();pull.classList.remove('load');$('page').style.transform='';return}
  if(!pull.isConnected)document.querySelector('header').append(pull);
  const w=innerWidth,x=.5,e=10+d*.15,m=10+d*.86;
  pull.querySelector('path').setAttribute('d',`M0 0H${w}V10C${w*(x+.32)} ${e} ${w*(x+.14)} ${m} ${w*x} ${m}S${w*(x-.32)} ${e} 0 10Z`);
  const b=pull.querySelector('b');b.style.opacity=Math.min(1,d/60);b.style.transform=`translateY(${Math.max(0,d*.62-8)}px)`;$('page').style.transform=`translateY(${d*.55}px)`;
}
function settle(to){
  cancelAnimationFrame(spring);if(calm.matches)return stretch(to);let v=0;
  const f=()=>{v=v*.72+(to-depth)*.16;const n=depth+v;if(Math.abs(to-n)<.5&&Math.abs(v)<.5||n<=0)return stretch(to);stretch(n);spring=requestAnimationFrame(f)};
  spring=requestAnimationFrame(f);
}
function dropPull(){cancelAnimationFrame(spring);grip=null;if(depth)stretch(0)}
// Trả về true khi mọi số liệu trên màn hình vừa được tải mới.
async function freshen(){
  const active=state,id=nav;
  try{
    if(tab===1)return await loadOrders(pageNo);
    if(tab===3)return await ledger();
    if(tab===4)return await drawReport();
    if(tab===2){await loadMenu();if(state!==active)return;if(id===nav){filters();products()}return true}
    if(shut())await refreshState();if(state!==active)return;
    const r=await api('orderPage',{prior:false,q:'',day:'',page:0});if(state!==active)return;
    cache.orders=stamp(r);notePrior(r.prior);state.today=r.today;peek='';today();await watchBoard(true);return true;
  }catch(e){if(state===active)fail(e)}
}
async function release(){
  if(depth<62||pulling)return settle(pulling?54:0);
  pulling=true;pull.classList.add('load');settle(54);
  const active=state,id=()=>tab,was=tab,[ok]=await Promise.all([freshen(),new Promise(r=>setTimeout(r,600))]);
  pulling=false;pull.classList.remove('load');if(depth)settle(0);
  if(ok&&state===active&&id()===was&&!selling&&$('toast').hidden)notice('Up to date.',null,true);
}
addEventListener('touchstart',e=>{
  const t=e.touches[0];grip=e.touches.length===1&&state&&!selling&&!busy&&!pulling&&scrollY<=0&&!$('modal').open&&!$('confirm').open&&$('lock').hidden&&!e.target.closest('nav,input,select,textarea,dialog,#toast,.plot')?{x:t.clientX,y:t.clientY,on:false}:null;
},{passive:true});
addEventListener('touchmove',e=>{
  if(!grip)return;const t=e.touches[0],dx=t.clientX-grip.x,dy=t.clientY-grip.y;
  if(!grip.on){if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;if(dy<=Math.abs(dx)||scrollY>0){grip=null;return}grip.on=true;cancelAnimationFrame(spring)}
  stretch(dy>10&&scrollY<=0?110*(1-Math.exp(-(dy-10)/130)):0);
},{passive:true});
addEventListener('touchend',()=>{const on=grip?.on;grip=null;if(on&&depth)release()},{passive:true});
addEventListener('touchcancel',()=>{const on=grip?.on;grip=null;if(on&&depth)settle(0)},{passive:true});

/* ---------- Giao diện sáng, tối ---------- */
const themes={auto:'Auto',light:'Light',dark:'Dark'};
const themeRow=()=>'<div id="themeRow"><label>Appearance</label><div class="segment">'+Object.entries(themes).map(([k,v])=>btn('theme',v,themeChoice()===k?'active':'',k)).join('')+'</div></div>';
function setTheme(v){store('theme',v);applyTheme();if($('themeRow')){$('themeRow').outerHTML=themeRow();pills()}}

/* ---------- Thao tác ---------- */
const jobOf=key=>queue().find(j=>j.data.key===key);
const actions={
  key:press,tab:v=>go(+v),close:closeBox,settings,closing:()=>shut()?actions.hide():closing(),pin:newPin,hide:async()=>{try{await rpc('logout',auth.token)}catch(e){if(!expired(e)&&!e.network)throw e}lockLocal()},
  newOrder:async()=>{if(attempt)return go(0,true);if((cart.version||cart.items.length)&&!await ask('Discard changes and start a new order?','Discard'))return;cart=blank();persist();go(0,true)},
  resume:()=>go(0,true),chooseOrder:()=>go(1),priorOrders:()=>go(1,false,true),
  reload:()=>tab===1?loadOrders(pageNo):tab===3?void ledger():void drawReport(),
  category:v=>{category=v;filters();products(true)},add,cup:editCup,cupOf:id=>editCup(lineOf(id)),minusOf:id=>lineQty(lineOf(id),-1),lineMinus:i=>lineQty(i,-1),linePlus:i=>lineQty(i,1),
  cart:()=>$('cart').classList.add('open'),back:()=>$('cart').classList.remove('open'),
  type:v=>{cart.type=v;persist();drawCart()},
  clear:async()=>{if(await ask('Clear cart? Saved orders remain in Receipts.','Clear',true)){cart=blank();persist();$('cart').classList.remove('open');products();drawCart()}},
  refresh:async()=>{
    await loadMenu();
    if(await ask('Apply new prices and remove hidden items?','Apply')){cart.items=cart.items.flatMap(v=>{const p=state.menu.find(p=>p.id===v.id&&p.available);if(!p)return [];
      const gone=new Set(extras(p.category,v.pref).filter(o=>o[1]===undefined).map(o=>o[0])),pref=(v.pref||'').split(' · ').filter(k=>!gone.has(k)).join(' · ');return [{...v,pref,price:unitPrice(p,pref),name:p.name}]});
      cart.items=cart.items.filter((v,i,a)=>{const first=a.find(k=>k.id===v.id&&(k.pref||'')===(v.pref||''));if(first===v)return true;first.qty=Math.min(999,first.qty+v.qty)});persist()}
    filters();products();drawCart();
  },
  save:()=>submitOrder('save'),pay:()=>submitOrder('pay'),retry:()=>submitOrder(),checkout:()=>checkout(),method:checkout,denom:v=>{$('received').value=v;calc()},
  propose:async()=>{
    if(cart.discount<0||cart.discount>sub())throw Error('Review discount.');
    cart.revisionKey=cart.revisionKey||uuid();persist();
    const o=await api('propose',{...cart,customer:(cart.customer||'').trim(),total:php(sub()-cart.discount),key:cart.revisionKey});
    cart=blank();persist();delete cache.orders;go(1);if(o.pending)await settlement(o.pending);
  },
  orderPage:p=>{loadOrders(+p);window.scrollTo(0,0)},reopen,settlement,view:async id=>showReceipt(await api('detail',{id})),print:()=>window.print(),
  refund:id=>reason('refund',id),void:id=>reason('void',id),editEntry,changeMethod,
  cancel:async id=>{
    if(attempt?.data.id===id)return notice('Check the pending transaction first.');
    if(!await ask('Cancel unpaid order?','Cancel order',true))return;
    await api('cancel',orders.find(v=>v.id===id));if(cart.id===id){cart=blank();persist()}cache={};loadOrders(pageNo);
  },
  deleteInvoice:async id=>{
    if(attempt?.data.id===id)return notice('Check the pending transaction first.');
    const o=orders.find(v=>v.id===id);if(!await ask('Permanently delete receipt #'+o.no+' and related records from Google Sheets?','Delete',true))return;
    await api('deleteInvoice',{id,version:o.version});if(cart.id===id){cart=blank();persist()}cache={};loadOrders(pageNo);
  },
  edit,manageCats,catOptions,ogSet:addSet,ogMore:j=>{keepOptions();og.sets[j].items.push(['','']);drawOptions('ogItem'+j+'_'+(og.sets[j].items.length-1))},ogCut:v=>{const [j,k]=v.split('|');keepOptions();og.sets[j].items.splice(k,1);if(!og.sets[j].items.length)og.sets[j].items.push(['','']);drawOptions()},ogDrop:j=>{keepOptions();og.sets.splice(j,1);drawOptions()},ogKind:v=>{const [j,k]=v.split('|');keepOptions();og.sets[j].many=!!k;drawOptions()},newCat:()=>catForm(''),renameCat:catForm,
  removeCat:async name=>{const n=state.menu.filter(v=>v.category===name).length;if(await ask('Delete category '+name+' and '+n+' items from the menu?','Delete',true))await changeCat('remove',name,'')},
  startShift,closeCount,goUnpaid:()=>{closeBox();nextFilter='UNPAID';go(1)},
  slip:async day=>showSlips(await api('slip',day?{day}:{})),cal:toggleCal,calMove:v=>{const [y,m]=calMonth.split('-').map(Number);calMonth=new Date(Date.UTC(y,m-1+Number(v),1)).toISOString().slice(0,7);calPick='';drawCal()},calDay:d=>{calPick=calPick===d?'':d;drawCal()},
  seeBill:()=>showReceipt(big),nextOrder:()=>{closeBox();if(!selling)go(0,true)},
  billFilter:v=>{billFilter=v;for(const b of $('billFilter').children)b.classList.toggle('active',b.dataset.val===v);loadOrders()},
  moreDays:()=>{ledgerDays+=14;ledger()},quickEntry:i=>{const v=repeats(cache.ledger||[])[i];if(v){entry('EXPENSE',v);$('amount').select()}},
  entry,period:v=>{period=v;drawReport()},reportDay:v=>openDay(v||state.today),enterBalance,fixBalance,csv,
  showQueue,sendNow:async()=>{tries=0;await flush();if(state)showQueue()},
  dropJob:async key=>{const j=jobOf(key);if(j&&await ask((j.action==='pay'?'This order was already paid by the customer. ':'')+'Discard order '+money(j.data.total)+'?','Discard',true)){patchJob(key,null);syncPill();showQueue()}},
  fixJob:async key=>{
    const j=jobOf(key);if(!j)return;
    if(attempt)return notice('Check the pending transaction in the cart first.');
    if(cart.items.length&&!await ask('Replace the current cart with this order?','Replace'))return;
    const {id,items,type,discount,table,note,customer}=j.data;cart={id,items,type,discount,table,note,customer};persist();patchJob(key,null);syncPill();go(0,true);
  },
  peek:showSales,madeIt:id=>markJob(id,true),remake:id=>markJob(id,false),theme:setTheme,install:installApp,devices,kick,nameDevice
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&!b.disabled)run(()=>shut()&&LOCKED.has(b.dataset.act)?notice(shutText):actions[b.dataset.act](b.dataset.val),b)});
document.addEventListener('keydown',e=>{if(!$('lock').hidden&&!$('modal').open&&!busy){if(/^\d$/.test(e.key))run(()=>press(e.key));else if(e.key==='Backspace')press('del')}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;checkExpiry();if(shut())refreshShut();if(state){flush();priorBanner();sendTicks();watchBoard()}navigator.serviceWorker?.getRegistration().then(r=>r?.update()).catch(()=>{})});
addEventListener('online',()=>{offline=false;tries=0;syncPill();flush();sendTicks();watchBoard()});
addEventListener('offline',()=>{offline=true;syncPill()});
$('modal').oncancel=e=>{e.preventDefault();if(!busy)closeBox()};
// Nút Back của Android: đóng lớp đang mở, rồi về màn chính, sau đó mới thoát.
addEventListener('popstate',()=>{
  if(!state)return;
  const layer=busy||$('modal').open||$('cart')?.classList.contains('open');
  if(!busy){if($('modal').open)closeBox();else if($('cart')?.classList.contains('open'))$('cart').classList.remove('open');else if(tab||selling)go(0)}
  if(layer)history.pushState({otr:1},'');
});

/* ---------- Cài app và cập nhật ---------- */
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let prompt=null;
const canInstall=()=>!installed&&(prompt||ios);
addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;$('install').hidden=installed});
addEventListener('appinstalled',()=>{prompt=null;$('install').hidden=true});
async function installApp(){
  if(prompt){const p=prompt;prompt=null;p.prompt();await p.userChoice;return}
  dialog('Install on iPhone or iPad','<ol><li>Open this page in <b>Safari</b>.</li><li>Tap <b>Share</b>.</li><li>Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.</li></ol>'+btn('close','Got it','primary full'));
}
if('serviceWorker' in navigator){
  const had=!!navigator.serviceWorker.controller;let reloading=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!reloading){reloading=true;location.reload()}});
  navigator.serviceWorker.register('sw.js').then(reg=>{
    const offer=()=>{if(reg.waiting&&navigator.serviceWorker.controller)notice('A new version is ready.',{text:'Update',run:()=>{if(!busy)reg.waiting?.postMessage('update')}})};
    // Lỡ thông báo thì nhắc lại: khi mở lại app, và mỗi 10 phút với máy để mở cả ngày. Không chen ngang lúc đang thu tiền.
    const remind=()=>{if(document.hidden||busy||$('modal').open||$('confirm').open||!$('toast').hidden)return;if(reg.waiting)offer();else reg.update().catch(()=>{})};
    document.addEventListener('visibilitychange',()=>setTimeout(remind,1500));setInterval(remind,600000);
    offer();reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')offer()})});
  }).catch(()=>{});
}
navigator.storage?.persist?.().catch(()=>{});

/* ---------- Khởi động ---------- */
$('settings').innerHTML=icon(5);$('settings').dataset.act='settings';$('logout').dataset.act='closing';$('sync').dataset.act='showQueue';$('install').dataset.act='install';
$('install').hidden=!canInstall();
$('keys').innerHTML=[1,2,3,4,5,6,7,8,9,null,0,'del'].map(n=>n===null?'<span></span>':btn('key',n==='del'?'Delete':n,'',n)).join('');
dots();lockHint();
{
  const saved=load('state');
  if(auth&&saved&&Date.now()+auth.offset<auth.expires)start(saved,true);
  else{if(auth){auth=null;store('auth',null)}if(!API_URL)$('pinError').textContent='The app is not connected to the register yet.'}
}
