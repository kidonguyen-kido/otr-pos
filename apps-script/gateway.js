// ===== Cổng cho app OTR trên điện thoại. Nằm trong tệp app-gateway.gs riêng. =====
// App chỉ gọi được các hàm dưới đây, vẫn phải có PIN (riêng pulse chỉ trả lời có gì mới hay không). Bản web cũ đã tắt: doGet chỉ trả về một dòng chữ.
// Trả chữ thường, không trả HTML, để trang này không gọi được google.script.run. Muốn mở lại: return oldWeb_().
function doGet(){
  return ContentService.createTextOutput('The web version is closed. Please use the app: https://kidonguyen-kido.github.io/otr-pos/');
}
const G={open:'Open',auto:'Auto-closed',closed:'Closed',orders:'Orders',items:'Order_Items',daily:'Daily_Reports',customer:true,color:'#2b64cd',
  ledger:'Transactions',
  e:{cannot:'This entry cannot be edited.',voided:'This entry was voided.',stale:'This entry was changed on another device. Refresh and try again.',check:'Check the category and the method.',day:'Choose a business day within the last year, up to today.',
    gone:'Receipt not found. Refresh the list.',notPaid:'Only a paid receipt without an open edit can be changed.',staleBill:'This receipt was changed on another device. Refresh and try again.',
    edited:'Edited',was:'was',dayWas:'day',income:'Income',expense:'Expense',bill:'Receipt',changed:'edited',doneAt:'edited at',outside:'Outside POS sales'},
  slip:'Closing slip',slipNote:'Written by the app when the shift is closed, and read back to show the slip. Do not edit by hand.',
  viewOnly:'The register is closed, view only. To sell again, update the app and tap Reopen shift.',newShift:'SESSION: The shift has changed. Enter the PIN to continue.',badCount:'Check the closing amounts.',needWhy:'The cash does not match. Enter a reason.',
  money:n=>(n<0?'−':'')+'₱'+Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+\.)/g,','),
  t:{day:'Business day',open:'Opened',close:'Closed',again:'Reopened',before:'Closed before at',count:'Paid receipts',gross:'Gross sales',pos:'POS sales',outside:'Outside POS sales',sales:'Total sales',income:'Other income',refund:'Refunds',expense:'Expenses',netCash:'Net cash',netBank:'Net transfers',unpaid:'Outstanding',
    openCash:'Opening cash',expCash:'Expected cash',cash:'Counted cash',gapCash:'Cash difference',why:'Reason',same:'Matches',autoCash:'Closing cash, calculated',counted:'Cash count',check:'Auto check',see:'To check',fixed:'Changed after closing'}};
const REMOTE={
  openCounter:pin=>{
    const session=unlock_(pin);
    return {session,data:init_(session.token)};
  },
  api:(token,action,data)=>{
    if(viewing_())viewPatch_(action);
    if(action==='init')return init_(token);
    if(action==='orderPage'&&data&&(data.f||data.q))return findOrders_(token,data);
    if(action==='slip')return through_(token,db=>slip_(db,data||{}));
    if(action==='gaps')return through_(token,db=>gaps_(db,data||{}));
    if(action==='closeInfo')return closeInfo_(token);
    if(action==='saveOptions')return through_(token,db=>saveOptions_(db,data||{}));
    if(action==='report'&&data&&data.day)return dayReport_(token,data);
    if(action==='making')return near_(todayPlan_(),()=>making_(token));
    if(action==='fixOpening')return through_(token,db=>fixOpening_(db,data||{}));
    if(action==='balances'){const r=api(token,action,data);return viewing_()&&viewRow_&&viewRow_[4]===G.auto?{...r,values:uncounted_(r.values),auto:true,fix:openFix_(r.day)}:{...r,fix:openFix_(r.day)}}
    if(action==='made')return made_(token,data);
    if(action==='editEntry')return editEntry_(token,data);
    if(action==='changeMethod')return through_(token,db=>changeMethod_(db,data||{}));
    if(action==='ledger')return byDay_(api(token,action,data));
    if(!ORDER_WRITES.includes(action))return api(token,action,data);
    try{return api(token,action,data)}finally{pulse_()}
  },
  pulse:rev=>typeof rev==='string'&&CacheService.getScriptCache().get('pulse')===rev,
  closeShift:(token,pin,expected,count)=>closeCounter_(token,pin,expected,count),
  startShift:(token,pin)=>startShift_(token,pin),
  beat:(token,d)=>beat_(token,d),
  devices:token=>devices_(token),
  kick:(token,id)=>kick_(token,id),
  changePin:(token,oldPin,newPin)=>changePin(token,oldPin,newPin),
  logout:token=>logout(token)
};
// ----- Đơn đang làm -----
// Chỉ đọc bảng Orders. Dấu tích nằm trong thuộc tính `made` của script, theo ca, không ghi vào sheet.
// Đơn tạo trước MAKING_FROM (lúc đưa tính năng này lên) không hiện, vì khi đó chưa ai tích.
const MAKING_FROM=new Date('2026-12-30T11:42:00+08:00').getTime();
const ORDER_WRITES=['save','pay','propose','cancel','refund','settle','deleteInvoice'];
// Mỗi lần đơn hay dấu tích đổi thì đổi `pulse`. Máy khác hỏi `pulse` thường xuyên, chỉ tải lại khi khác.
function pulse_(){
  try{const v=uid_();CacheService.getScriptCache().put('pulse',v,21600);return v}catch(e){return ''}
}
// Đổi món sau khi đã tích thì dấu này khác đi và đơn hiện lại. App tính cùng một cách.
function itemSign_(items){
  let h=0;
  for(const c of items.map(v=>v.id+'|'+(v.pref||'Iced')+'|'+Number(v.qty)).sort().join())h=(h*31+c.charCodeAt(0))%4294967296;
  return h.toString(36).padStart(7,'0').slice(-4);
}
// Mỗi dấu tích 12 ký tự: 8 ký tự đầu của mã đơn và 4 ký tự dấu của món.
function madeList_(p,shift){
  let m=null;try{m=JSON.parse(p.getProperty('made'))}catch(e){}
  return m&&m.s===shift?m.v.match(/.{12}/g)||[]:[];
}
function made_(token,x){
  key_(x.id);check_(/^[a-z0-9]{4}$/.test(x.sign));
  const shift=session_(token).shift,id=x.id.slice(0,8).toLowerCase();
  return locked_(()=>{
    const p=props_(),list=madeList_(p,shift).filter(v=>v.slice(0,8)!==id);
    if(x.done===true)list.push(id+x.sign);
    p.setProperty('made',JSON.stringify({s:shift,v:list.slice(-700).join('')}));
    pulse_();return true;
  });
}
function making_(token){
  const login=session_(token),p=props_();
  // Lấy pulse trước khi đọc: nếu có đơn chen vào giữa thì lần hỏi sau sẽ khác và tải lại.
  const rev=CacheService.getScriptCache().get('pulse')||pulse_(),before=p.getProperty('salesRevision');
  if(p.getProperty('redo'))throw Error('OTR_READ_AGAIN');
  const db=SpreadsheetApp.openById(p.getProperty('db')),shifts=sheet_(db,SHIFT_TAB),row=shifts.getRange(shifts.getLastRow(),1,1,5).getValues()[0];
  check_((viewRow_||row[4]==='Open')&&row[0]===login.shift,'SESSION: Shift closed.');
  const day=fmt_(row[2]),days=new Map(),dayOf=d=>{const k=+d;if(!days.has(k))days.set(k,fmt_(d));return days.get(k)};
  const today=rows_(db,'Orders').filter(r=>r[14]==='COMMITTED'&&r[13]!=='CANCELLED'&&r[2] instanceof Date&&dayOf(r[2])===day);
  const live=today.filter(r=>r[13]!=='REFUNDED'&&+r[17]>=MAKING_FROM),marks=new Map(madeList_(p,login.shift).map((v,i)=>[v.slice(0,8),[v.slice(8),i]]));
  const items=new Map(live.map(r=>[r[0],[]]));
  if(live.length){
    for(const a of rows_(db,'Order_Items'))if(items.has(a[1]))items.get(a[1]).push({id:a[3],name:a[4],qty:a[6],pref:a[9]||''});
    // Bill đã thu tiền rồi sửa thì món nằm trong bản sửa đã xác nhận.
    for(const v of revisions_(db))if(v[6]==='DONE'&&items.has(v[1])){
      const o=JSON.parse(v[5]);items.set(v[1],o.items.map(a=>({id:a.id,name:a.name,qty:a.qty,pref:a.pref||''})));
      if(o.customer!==undefined)live.find(r=>r[0]===v[1])[20]=o.customer;
    }
  }
  if(p.getProperty('redo')||before!==p.getProperty('salesRevision'))throw Error('OTR_READ_AGAIN');
  const open=[],done=[];
  for(const r of live){
    const list=items.get(r[0]);if(!list.length)continue;
    const mark=marks.get(r[0].slice(0,8).toLowerCase()),sign=itemSign_(list);
    const o={id:r[0],no:r[1],type:r[5],customer:String(r[20]||''),at:+r[17],items:list,sign};
    if(mark&&mark[0]===sign)done.push([mark[1],o]);else open.push(mark?{...o,changed:true}:o);
  }
  done.sort((a,b)=>b[0]-a[0]);
  return {rev,day,total:today.length,open:open.slice(-80),done:done.slice(0,12).map(v=>v[1]),doneCount:done.length};
}
// Giống unlock() trong Mã.gs, chỉ khác: ca của ngày bán hàng này đã chốt thì chỉ vào xem.
function unlock_(pin){
  return locked_(()=>{
    verify_(pin);
    const db=SpreadsheetApp.openById(props_().getProperty('db'));recover_(db);settleFix_(db);autoCloseIfDue_(db,new Date());
    return login_(db);
  });
}
function login_(db){
  const p=props_(),shut=closedShift_(db),shift=shut||openShift_(db),now=Date.now(),token=uid_()+uid_();
  if(shut)p.setProperty('viewShift',shut);else p.deleteProperty('viewShift');
  const day=fmt_(new Date(now)),sessions=registerSessions_(p,shift,now);
  const expires=+date_(shut?bizDay_():fmt_(lastShift_(db).row[2]))+26*3600000;
  check_(expires>now,'SESSION: Shift closed.');
  // Tối đa MAX_DEVICES máy: máy lâu không dùng nhất phải nhập lại PIN.
  const cache=CacheService.getScriptCache(),seen={};
  if(sessions.length>=MAX_DEVICES)try{Object.assign(seen,cache.getAll(sessions.map(v=>'seen.'+v.digest)))}catch(e){}
  const used=v=>Number(seen['seen.'+v.digest])||v.at||0;
  sessions.sort((a,b)=>used(b)-used(a));
  sessions.splice(MAX_DEVICES-1).forEach(v=>{try{cache.put('out.'+v.digest,'1',21600)}catch(e){}});
  sessions.push({digest:hash_(shift+':'+token),expires,at:now});
  p.setProperties({session:JSON.stringify(sessions),sessionShift:shift});
  return {token,day,expires,now};
}
function forget_(token){const {sessions,index}=session_(token);sessions.splice(index,1);props_().setProperty('session',JSON.stringify(sessions))}
// ----- Quầy đã đóng, phiếu chốt ca, tiền cuối ngày -----
// Chốt ca xong, đăng nhập lại chỉ để xem: thuộc tính viewShift giữ mã ca đã chốt đang được xem. Mọi thao tác ghi bị chặn.
// Phiếu chốt nằm ở cột G.slip của trang ngày bán hàng, mỗi dòng là "Nhãn: giá trị".
const VIEW_ACTIONS=['init','menu','categoryList','request','priorDue','orderPage','preview','detail','ledger','report','balances','making','slip','gaps'];
let viewRow_=null;
function viewing_(){const p=props_(),v=p.getProperty('viewShift');return !!v&&v===p.getProperty('sessionShift')}
// Trước 02:00 vẫn là ngày bán hàng hôm trước.
function bizDay_(){return fmt_(new Date(Date.now()-2*3600000))}
function lastShift_(db){const s=sheet_(db,SHIFT_TAB),last=s.getLastRow();return {s,last,row:last>1?s.getRange(last,1,1,5).getValues()[0]:null}}
// Từ 02:00 tới giờ này đăng nhập không tự mở ca mới. Muốn bán sớm thì bấm nút mở ca. Bằng giờ hẹn mở ca trong Mã.gs.
const OPEN_AT='09:00';
function early_(){const now=fmt_(new Date(),'HH:mm');return now>='02:00'&&now<OPEN_AT}
// Mã ca đã chốt nếu lần đăng nhập này chỉ để xem. Tới giờ mở của ngày bán hàng mới thì đăng nhập mở ca.
function closedShift_(db){
  const {row}=lastShift_(db);
  return row&&row[4]!==G.open&&row[2] instanceof Date&&(early_()||fmt_(row[2])>=bizDay_())?row[0]:'';
}
// Cho các hàm đọc của Mã.gs chạy trên ca đã chốt, chỉ có hiệu lực trong lần gọi này.
function viewPatch_(action){
  check_(VIEW_ACTIONS.includes(action),G.viewOnly);
  const p=props_(),db=SpreadsheetApp.openById(p.getProperty('db')),{row}=lastShift_(db);
  check_(row&&row[0]===p.getProperty('sessionShift')&&row[4]!==G.open,G.newShift);
  viewRow_=row;const day=fmt_(row[2]),open=[row[0],row[1],row[2],'',G.open];
  saleDay_=()=>day;balances_=savedBalances_;autoCloseIfDue_=(d,now,info)=>{if(info)info.row=open;return false};
  viewApi_(db,open);
}
function closedInfo_(){
  if(!viewRow_)return null;
  const [,,open,end,status]=viewRow_,same=fmt_(open)>=bizDay_(),[h,m]=OPEN_AT.split(':');
  return {day:fmt_(open),time:end instanceof Date?fmt_(end,'HH:mm'):'',auto:status===G.auto,same,openAt:OPEN_AT,opens:!same&&early_()?+date_(fmt_(new Date()))+(h*60+ +m)*60000:0};
}
function init_(token){if(!viewRow_&&viewing_())viewPatch_('init');return {...api(token,'init'),options:options_,closed:closedInfo_()}}
// Mở ca từ màn hình quầy đã đóng. Cùng ngày bán hàng thì mở lại đúng ca vừa chốt và phải nhập PIN.
function startShift_(token,pin){
  const session=locked_(()=>{
    session_(token);
    const p=props_(),db=SpreadsheetApp.openById(p.getProperty('db')),{s,last,row}=lastShift_(db);
    check_(viewing_()&&row&&row[0]===p.getProperty('sessionShift')&&row[4]!==G.open,G.newShift);
    recover_(db);
    // Khác ngày bán hàng: người dùng tự bấm nút nên mở ca mới, kể cả trước OPEN_AT.
    if(fmt_(row[2])>=bizDay_()){verify_(pin);reopen_(db,s,last,row)}else openShift_(db);
    forget_(token);
    return login_(db);
  });
  return {session,data:init_(session.token)};
}
function reopen_(db,s,last,row){
  const now=fmt_(new Date(),'HH:mm dd/MM/yyyy'),day=fmt_(row[2]),p=props_(),cell=s.getRange(last,4),c=slipColumn_(s),old=String(s.getRange(last,c).getValue());
  cell.setNote([cell.getNote(),G.t.close+' '+(row[3] instanceof Date?fmt_(row[3],'HH:mm dd/MM'):'')+', '+G.t.again+' '+now].filter(Boolean).join('\n'));
  // Tiền cuối ngày được đếm lại ở lần chốt sau. Số cũ vẫn nằm trong phiếu.
  const key='balance.'+day,b=JSON.parse(p.getProperty(key)||'[null,null,null,null]'),d=dailyRow_(db,day);
  b[2]=b[3]=null;p.setProperty(key,JSON.stringify(b));
  if(d)d.s.getRange(d.i,11,1,2).setValues([['','']]);
  putSlip_(s,last,c,G.t.again+': '+now+(old?'\n'+old:''));
  s.getRange(last,4,1,20).setValues([['',G.open,...shiftLine_(last)]]);SpreadsheetApp.flush();
}
function dailyRow_(db,day){
  const s=sheet_(db,G.daily),n=s.getLastRow()-1;if(n<1)return null;
  const i=s.getRange(2,1,n,1).getValues().findIndex(r=>r[0] instanceof Date&&fmt_(r[0])===day);
  return i<0?null:{s,i:i+2};
}
// Đọc mỗi bảng một lần trong lần gọi này. Chỉ dùng khi không còn ghi vào đơn và thu chi nữa.
function memo_(){const read=rows_,m={};nearOn_=true;rows_=(db,n)=>m[n]||(m[n]=read(db,n))}
// Mượn đường 'void' của api để giữ nguyên các bước kiểm tra phiên, khóa ghi và ca bán hàng.
function through_(token,fn){void_=db=>fn(db);return api(token,'void')}
function closeInfo_(token){return through_(token,db=>{memo_();return shiftInfo_(db,currentShift_(db))})}
function shiftInfo_(db,c){const day=saleDay_(db);return {...c.preview,balances:balances_(db,day),review:review_(db,day)}}
// Bill cần xem lại trước khi chốt: chưa thu, đã hoàn, giảm từ 20% trở lên.
function review_(db,day){
  const out={unpaid:[],refunded:[],cut:[],prior:{count:0,amount:0}},revs=revisions_(db),days=new Map();
  const dayOf=d=>{const k=+d;if(!days.has(k))days.set(k,fmt_(d));return days.get(k)};
  for(const r of rows_(db,G.orders)){
    if(r[14]!=='COMMITTED'||r[13]==='CANCELLED'||!(r[2] instanceof Date))continue;
    const d=dayOf(r[2]);if(r[13]==='UNPAID'&&d<day){out.prior.count++;out.prior.amount+=r[9]}
    if(d!==day)continue;
    const o=latest_(summary_(r),revs),v={id:o.id,no:o.no,time:o.time,total:o.total,discount:o.discount,customer:o.customer||''};
    if(r[13]==='UNPAID')out.unpaid.push(v);else if(r[13]==='REFUNDED')out.refunded.push(v);
    if(r[13]!=='REFUNDED'&&o.subtotal>0&&o.discount/o.subtotal>=0.2)out.cut.push(v);
  }
  out.prior.amount=cents_(out.prior.amount);return out;
}
function cents_(v){return Math.round(v*100)/100}
function closeCounter_(token,pin,expected,count){return locked_(()=>{
  session_(token);check_(!viewing_(),G.viewOnly);verify_(pin);
  const p=props_(),db=SpreadsheetApp.openById(p.getProperty('db'));
  recover_(db);check_(!autoCloseIfDue_(db,new Date()),G.newShift);memo_();
  const c=currentShift_(db),{sheet,last,now,totals,preview}=c;
  if(JSON.stringify(expected)!==JSON.stringify(totals))return {changed:shiftInfo_(db,c)};
  const day=saleDay_(db),row=sheet.getRange(last,1,1,5).getValues()[0];
  let b=balances_(db,day),why='';
  if(count){
    const has=v=>v!==null&&v!==undefined;
    // Chỉ đếm tiền mặt. Bản app cũ còn gửi số dư ngân hàng thì bỏ qua.
    check_(validBalance_(count.cash)&&(!has(count.openCash)||validBalance_(count.openCash)),G.badCount);
    const key='balance.'+day,a=JSON.parse(p.getProperty(key)||'[null,null,null,null]');
    if(b[0]===null&&has(count.openCash))a[0]=cents_(count.openCash);
    const open=b[0]===null?a[0]:b[0];why=str_(count.why||'',150).replace(/\s+/g,' ');
    check_(open===null||!has(open)||why||cents_(count.cash-open-b[4])===0,G.needWhy);
    a[2]=cents_(count.cash);a[3]=null;
    // Ô trống phải xóa trong bảng trước, nếu không syncBalances_ sẽ lấy lại số cũ.
    const d=dailyRow_(db,day);d.s.getRange(d.i,12).setValue('');
    p.setProperty(key,JSON.stringify(a));b=balances_(db,day);
  }
  const col=slipColumn_(sheet),old=String(sheet.getRange(last,col).getValue());
  const text=slipText_(row,now,preview,b,why,old);putSlip_(sheet,last,col,text);
  p.deleteProperty('session');p.deleteProperty('appSessions');
  sheet.getRange(last,4,1,20).setValues([[now,G.closed,...shiftLine_(last,totals)]]);SpreadsheetApp.flush();
  return {time:fmt_(now,'HH:mm'),count:totals[0],net:totals[7],day,lines:slipLines_(text)};
})}
// Cột phiếu chốt nằm sau cột cuối đang dùng, tạo tiêu đề ở lần dùng đầu.
// ----- Ca tự đóng lúc 02:00 (Mã.gs gọi autoSlip_ ngay sau khi ghi dòng chốt) -----
// Không có ai đếm tiền, nên tiền cuối ngày là số tính ra: đầu ngày + thu - chi. Mọi chỗ hiện số này đều ghi rõ là chưa đếm.
function uncounted_(b){return b&&b.map((v,k)=>k===8?null:v)}
function autoDay_(db,day){
  const s=sheet_(db,SHIFT_TAB),n=s.getLastRow()-1;
  return n>0&&s.getRange(2,3,n,3).getValues().some(r=>r[0] instanceof Date&&fmt_(r[0])===day&&r[2]===G.auto);
}
function autoSlip_(db,last){
  const s=sheet_(db,SHIFT_TAB),row=s.getRange(last,1,1,5).getValues()[0];
  check_(row[4]===G.auto&&row[2] instanceof Date&&row[3] instanceof Date,'This shift was not closed automatically.');
  const day=fmt_(row[2]),orders=rows_(db,G.orders),ledger=rows_(db,'Transactions'),totals=shiftTotals_(orders,ledger,row[2],row[3]);
  const p=figures_(db,row,orders,ledger,totals);
  let b=balances_(db,day);
  if(b[2]===null&&b[6]!==null&&validBalance_(b[6])){
    b=balances_(db,day,{day,index:2,amount:b[6]});
    const c=dailyRow_(db,day);c.s.getRange(c.i,11).setNote('Calculated when the shift closed by itself: opening cash + cash in - cash out. Not counted.');
  }
  const col=slipColumn_(s),old=String(s.getRange(last,col).getValue());
  putSlip_(s,last,col,[slipText_(row,row[3],p,null,'',old),...autoLines_(db,orders,day,totals,b).map(v=>v.join(': '))].join('\n'));SpreadsheetApp.flush();
}
function autoLines_(db,orders,day,totals,b){
  const t=G.t,m=G.money,bad=autoCheck_(db,orders,day,totals,b),lines=[[t.openCash,b[0]===null?'Not entered':m(b[0])]];
  if(b[2]!==null)lines.push([t.autoCash,m(b[2])]);else if(b[6]!==null)lines.push([t.expCash,m(b[6])]);
  lines.push([t.counted,'Not counted, closed automatically'],[t.check,bad.length?bad.length+' to review':'All figures match'],...bad.slice(0,12).map(v=>[t.see,v]));
  return lines;
}
// Tự kiểm số của ngày: món khớp bill, giảm giá, tiền nhận và tiền thối, số bill trùng, khoản sửa chưa thu, tổng tiền mặt và chuyển khoản.
function autoCheck_(db,orders,day,totals,b){
  const bad=[],mine=orders.filter(r=>r[0]&&r[14]==='COMMITTED'&&r[13]!=='CANCELLED'&&r[2] instanceof Date&&fmt_(r[2])===day),sums=new Map(mine.map(r=>[r[0],0])),seen=new Set();
  for(const v of rows_(db,G.items))if(sums.has(v[1]))sums.set(v[1],sums.get(v[1])+v[6]*v[7]);
  const wait=new Set(revisions_(db).filter(r=>r[6]==='WAIT').map(r=>r[1])),unpaid=mine.filter(r=>r[13]==='UNPAID');
  for(const r of mine){
    const no='Receipt #'+r[1],paid=r[13]==='PAID'||r[13]==='REFUNDED';
    if(cents_(sums.get(r[0]))!==cents_(r[7])||cents_(r[7]-r[8])!==cents_(r[9]))bad.push(no+' does not match its items');
    if(paid&&![CASH,BANK].includes(r[10]))bad.push(no+' has no payment method');
    if(paid&&r[10]===CASH&&cents_(r[11]-r[9])!==cents_(Number(r[12])||0))bad.push(no+': the change is wrong');
    if(seen.has(r[1]))bad.push(no+' is used twice');seen.add(r[1]);
    if(wait.has(r[0]))bad.push(no+' has an edit that was not settled');
  }
  if(unpaid.length)bad.push(unpaid.length+' unpaid · '+G.money(cents_(unpaid.reduce((s,r)=>s+r[9],0))));
  if(cents_(totals[1]+totals[2]-totals[3]-totals[4])!==cents_(totals[7]))bad.push('Cash and transfers do not add up to the sales');
  if(b[0]===null)bad.push('Opening cash was not entered, so the closing cash cannot be calculated');
  else if(b[6]!==null&&b[6]<0)bad.push('Expected cash is below zero, check the opening cash');
  return bad;
}
function slipColumn_(s){
  const n=s.getLastColumn(),i=s.getRange(1,1,1,n).getValues()[0].indexOf(G.slip);if(i>=0)return i+1;
  const col=Math.max(23,n)+1,have=s.getMaxColumns();if(have<col)s.insertColumnsAfter(have,col-have);
  s.getRange(1,col).setValue(G.slip).setBackground(G.color).setFontColor('#ffffff').setFontWeight('bold').setNote(G.slipNote);
  s.setColumnWidth(col,340);return col;
}
// Phiếu dài hơn chục dòng: giữ hàng thấp như các hàng khác, bấm vào ô là đọc được cả phiếu.
function putSlip_(s,row,col,text){s.getRange(row,col).setValue(text);s.setRowHeightsForced(row,1,21)}
function slipLines_(text){return text.split('\n').filter(Boolean).map(v=>{const i=v.indexOf(': ');return i<0?[v,'']:[v.slice(0,i),v.slice(i+2)]})}
function balanceText_(b,why){
  const t=G.t,m=G.money,out=[],put=(k,v)=>{if(v!==null&&v!==undefined)out.push([k,m(v)])};
  if(b&&b[2]!==null){put(t.openCash,b[0]);put(t.expCash,b[6]);put(t.cash,b[2]);if(b[8]!==null)out.push([t.gapCash,b[8]?(b[8]>0?'+':'')+m(b[8]):t.same])}
  if(why)out.push([t.why,why]);
  return out;
}
function slipText_(row,now,p,b,why,old){
  const t=G.t,m=G.money,[,,income,refund,expense,cash,bank,,unpaid]=p.totals,a=[
    [t.day,fmt_(row[2],'dd/MM/yyyy')],[t.open,fmt_(row[2],'HH:mm dd/MM/yyyy')],[t.close,fmt_(now,'HH:mm dd/MM/yyyy')],
    [t.count,String(p.dayCount)],[t.pos,m(p.posRevenue)],[t.outside,m(p.dayOutside)],[t.sales,m(cents_(p.posRevenue+p.dayOutside))],
    [t.income,m(cents_(income-p.outsideRevenue-p.extraRevenue))],[t.refund,m(refund)],[t.expense,m(expense)],[t.netCash,m(cash)],[t.netBank,m(bank)],[t.unpaid,m(unpaid)],...balanceText_(b,why)];
  // Ca được mở lại rồi chốt lần nữa: giữ giờ và số tiền đếm của lần chốt trước.
  const was=slipLines_(old),last=was.find(v=>v[0]===t.close);
  if(last){const c=was.find(v=>v[0]===t.cash),more=was.filter(v=>v[0]===t.before).map(v=>v[1]);a.push([t.before,[last[1]+(c?' · '+t.cash.toLowerCase()+' '+c[1]:''),...more].join(' | ')])}
  return a.map(v=>v.join(': ')).join('\n');
}
// Phiếu của một ngày. Không gửi ngày thì lấy ngày đã chốt gần nhất. Ca cũ hoặc ca tự đóng chưa có phiếu thì lập từ số liệu trong bảng.
function slip_(db,x){
  if(x.day)date_(x.day);
  const s=sheet_(db,SHIFT_TAB),n=s.getLastRow()-1,none={day:x.day||'',prev:'',next:'',slips:[]};if(n<1)return none;
  const width=s.getLastColumn(),rows=s.getRange(2,1,n,width).getValues(),at=s.getRange(1,1,1,width).getValues()[0].indexOf(G.slip);
  const shut=rows.filter(r=>r[4]!==G.open&&r[2] instanceof Date&&r[3] instanceof Date).map(r=>[fmt_(r[2]),r]),days=[...new Set(shut.map(v=>v[0]))].sort();
  const day=x.day||days[days.length-1]||'',t=G.t,m=G.money,num=v=>typeof v==='number'?m(v):'—';
  const list=shut.filter(v=>v[0]===day).map(v=>v[1]);
  return {day,prev:days.filter(d=>d<day).pop()||'',next:days.find(d=>d>day)||'',slips:list.map((r,i)=>{
    const text=at<0?'':String(r[at]),auto=r[4]===G.auto;if(text)return {auto,made:false,lines:slipLines_(text)};
    return {auto,made:true,lines:[[t.day,fmt_(r[2],'dd/MM/yyyy')],[t.open,fmt_(r[2],'HH:mm dd/MM/yyyy')],[t.close,fmt_(r[3],'HH:mm dd/MM/yyyy')],[t.count,String(r[14])],[t.gross,num(r[15])],[t.income,num(r[16])],[t.refund,num(r[17])],[t.expense,num(r[18])],[t.netCash,num(r[19])],[t.netBank,num(r[20])],[t.unpaid,num(r[22])],...(i===list.length-1?balanceText_(savedBalances_(db,day),''):[])]};
  })};
}
// Lệch tiền từng ngày trong tháng, chỉ những ngày đã nhập tiền cuối ngày.
function gaps_(db,x){
  check_(/^\d{4}-\d\d$/.test(x.month));
  const s=sheet_(db,G.daily),n=s.getLastRow()-1,days={};if(n<1)return days;
  const num=v=>typeof v==='number'?v:null;
  for(const r of s.getRange(2,1,n,18).getValues()){
    if(!(r[0] instanceof Date))continue;const day=fmt_(r[0]);if(day.slice(0,7)!==x.month||num(r[10])===null)continue;
    days[day]={counted:num(r[10]),need:num(r[14]),gap:num(r[16]),why:''};
  }
  const t=sheet_(db,SHIFT_TAB),k=t.getLastRow()-1,at=k<1?-1:t.getRange(1,1,1,t.getLastColumn()).getValues()[0].indexOf(G.slip);
  if(k>0)for(const r of t.getRange(2,3,k,3).getValues())if(r[0] instanceof Date&&days[fmt_(r[0])]&&r[2]===G.auto)Object.assign(days[fmt_(r[0])],{gap:null,auto:true});
  if(at>=0){const open=t.getRange(2,3,k,1).getValues();t.getRange(2,at+1,k,1).getValues().forEach(([v],i)=>{const d=v&&open[i][0] instanceof Date&&days[fmt_(open[i][0])],w=d&&slipLines_(String(v)).find(a=>a[0]===G.t.why);if(w)d.why=w[1]})}
  return days;
}
// ----- Tùy chọn theo nhóm món -----
// Mỗi nhóm một dòng trong bảng Settings: menuOptions | {"category":"Coffee","sets":[{"name":"Extras","many":true,"items":[["Extra shot",30]]}]}.
// Tên tùy chọn đi chung trong cột Drink options, sau độ ngọt và cách pha: "Less sugar · Iced · Extra shot". Đơn giá là giá món cộng các tùy chọn.
const OPTION_ROW='menuOptions',SEP=' · ',SUGAR=['Less sugar','Extra sugar'],PREP=['Iced','Hot','Less ice','Extra ice'];
let options_={};
function readOptions_(config){
  const out={};
  for(const [k,v] of config)if(k===OPTION_ROW)try{const o=JSON.parse(v);if(o.sets.length)out[o.category]=o.sets}catch(e){}
  return out;
}
// Tách phần độ ngọt, cách pha và phần tùy chọn thêm.
function splitPref_(value){
  const a=String(value||'').split(SEP).filter(Boolean),base=[];
  if(SUGAR.includes(a[0]))base.push(a.shift());
  if(PREP.includes(a[0]))base.push(a.shift());
  return {base:base.join(SEP),extra:a};
}
// Tổng tiền cộng thêm. Trả về null nếu có tùy chọn không còn, bị lặp, hoặc chọn hai món trong bộ chỉ được chọn một.
function extraPrice_(category,extra){
  const sets=options_[category]||[],left=new Set(extra);let sum=0;
  if(left.size!==extra.length)return null;
  for(const g of sets){
    const hit=g.items.filter(i=>left.has(i[0]));if(!g.many&&hit.length>1)return null;
    for(const [name,price] of hit){left.delete(name);sum+=price}
  }
  return left.size?null:cents_(sum);
}
// Mã.gs gọi khi ghi đơn: món trong thực đơn với giá đã cộng tùy chọn của dòng này.
function priced_(db,p,v){
  const extra=splitPref_(v.pref).extra;if(!p||!extra.length)return p;
  const add=extraPrice_(p.category,extra);return add===null?null:{...p,price:cents_(p.price+add)};
}
// Mã.gs gọi khi sửa bill đã thu: giữ giá trên bill cũ, kể cả khi giá món hay tùy chọn đã đổi.
function pricedEdit_(db,lines,p,v){
  const {extra}=splitPref_(v.pref),key=a=>a.slice().sort().join(SEP),mine=lines.filter(i=>i.id===v.id);
  const same=mine.find(i=>i.price===v.price&&key(splitPref_(i.pref).extra)===key(extra));if(same)return same;
  for(const i of mine){
    const cat=p?p.category:i.category,was=extraPrice_(cat,splitPref_(i.pref).extra),add=extraPrice_(cat,extra);
    if(was!==null&&add!==null&&cents_(i.price-was+add)===v.price)return {...i,price:v.price};
  }
  return priced_(db,p,v);
}
// Nối tùy chọn vào các hàm của Mã.gs, chỉ có hiệu lực trong lần gọi này.
function optionsOn_(){
  const list=categoryList_,change=changeCategory_,order=order_,edit=propose_,pref=cupPref_,load=db=>{options_=readOptions_(rows_(db,'Settings'))};
  categoryList_=(db,menu,config=rows_(db,'Settings'))=>{options_=readOptions_(config);return {...list(db,menu,config),options:options_}};
  // Chỉ đọc Settings khi đơn có tùy chọn. Đơn thường vẫn nhanh như trước.
  const need=(db,x)=>{if(Array.isArray(x.items)&&x.items.some(v=>v&&splitPref_(v.pref).extra.length))load(db)};
  order_=(db,x,paid)=>{need(db,x);return order(db,x,paid)};
  propose_=(db,x)=>{load(db);return edit(db,x)};
  cupPref_=value=>{const {base,extra}=splitPref_(value);if(!extra.length)return pref(value);if(base)pref(base);return value};
  // Đổi tên nhóm thì tùy chọn đi theo, xóa nhóm thì xóa luôn.
  changeCategory_=(db,x)=>{
    const commit=commit_,steps=[],target=x.op==='remove'?'':String(x.target||'').trim();
    rows_(db,'Settings').forEach(([k,v],i)=>{
      if(k!==OPTION_ROW)return;let o;try{o=JSON.parse(v)}catch(e){return}
      if(x.op!=='add'&&o.category===x.name){if(target!==x.name)steps.push(['Settings',i+2,[target?[k,JSON.stringify({...o,category:target})]:['','']]])}
      else if(target&&o.category===target)steps.push(['Settings',i+2,[['','']]]);
    });
    commit_=(d,a)=>commit(d,[...a,...steps]);
    try{return change(db,x)}finally{commit_=commit}
  };
}
function saveOptions_(db,x){
  const cfg=rows_(db,'Settings'),{names}=categoryList_(db,undefined,cfg),seen=new Set(),norm=v=>v.toLowerCase();
  check_(names.includes(x.category),'Category changed. Reopen Categories.');
  check_(Array.isArray(x.sets)&&x.sets.length<=10,'Too many option sets.');
  const sets=x.sets.map(g=>{
    check_(g&&typeof g.many==='boolean'&&Array.isArray(g.items)&&g.items.length>0&&g.items.length<=30,'Check the options.');
    return {name:str_(g.name,30,true),many:g.many,items:g.items.map(i=>{
      const name=str_(Array.isArray(i)?i[0]:'',40,true).replace(/\s+/g,' '),k=norm(name);
      check_(!name.includes(SEP.trim())&&!['Regular',...SUGAR,...PREP].some(b=>norm(b)===k),'"'+name+'" is already used by the app. Choose another name.');
      check_(!seen.has(k),'"'+name+'" is listed twice in this category.');seen.add(k);
      return [name,amount_(i[1],0,999999)];
    })};
  });
  let at=-1;cfg.forEach(([k,v],i)=>{if(k===OPTION_ROW&&at<0)try{if(JSON.parse(v).category===x.category)at=i}catch(e){}});
  if(at>=0||sets.length)commit_(db,[['Settings',(at<0?cfg.length:at)+2,[sets.length?[OPTION_ROW,JSON.stringify({category:x.category,sets})]:['','']]]]);
  return categoryList_(db);
}
// Tìm và lọc hóa đơn trên máy chủ, vì danh sách chỉ tải từng trang 30 bill.
function plain_(v){return String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d')}
function findOrders_(token,x){
  const base=orderPage_;
  orderPage_=(db,x,shift)=>near_(pagePlan_(x,shift),()=>{
    const f=x.f||'',q=plain_(str_(x.q||'',60)).trim();if(!f&&!q)return base(db,x,shift);
    check_(['','UNPAID','REFUNDED','cash','bank'].includes(f));if(x.day)date_(x.day);
    memo_();const read=rows_,today=shiftDate_(shift),day=x.day||today,all=read(db,G.orders),days=new Map(),prior={count:0,amount:0};
    const dayOf=d=>{const k=+d;if(!days.has(k))days.set(k,fmt_(d));return days.get(k)};
    const near=all.filter(r=>{
      if(r[14]!=='COMMITTED'||r[13]==='CANCELLED')return false;
      const old=r[13]==='UNPAID'&&dayOf(r[2])<today;if(old){prior.count++;prior.amount+=r[9]}
      return x.prior?old:dayOf(r[2])===day;
    });
    const edited=new Map(revisions_(db).filter(r=>r[6]==='DONE').map(r=>[r[1],JSON.parse(r[5])])),names=new Map();
    if(/[a-z]/.test(q)){
      const ids=new Set(near.map(r=>r[0]));
      for(const r of read(db,G.items))if(ids.has(r[1]))names.set(r[1],(names.get(r[1])||'')+'\n'+plain_(r[4]));
      for(const [id,o] of edited)if(ids.has(id)&&o.items)names.set(id,o.items.map(v=>plain_(v.name)).join('\n'));
    }
    const has=r=>!q||plain_(r[1]).includes(q)||(names.get(r[0])||'').includes(q)||G.customer&&plain_((edited.get(r[0])||{}).customer??r[20]??'').includes(q);
    const keep=near.filter(r=>(!f||(f==='cash'||f==='bank'?r[13]==='PAID'&&r[10]===(f==='cash'?CASH:BANK):r[13]===f))&&has(r));
    rows_=(d,n)=>n===G.orders?keep:read(d,n);
    const total=r=>{const o=edited.get(r[0]);return o&&typeof o.total==='number'?o.total:r[9]};
    return {...base(db,{...x,q:''},shift),count:0,amount:0,prior:{count:prior.count,amount:cents_(prior.amount)},found:{n:keep.length,sum:cents_(keep.reduce((s,r)=>s+total(r),0))}};
  });
  return api(token,'orderPage',x);
}
// Quầy đã đóng thì không còn ai ghi, nên đọc thẳng, không cần khóa.
function viewApi_(db,open){
  saleDayForShift_=()=>fmt_(open[2]);
  api=(token,action,data)=>{session_(token);return dispatchOTR_(db,action,data||{},{row:open})};
}
// Sửa một khoản thu chi đã ghi. Mượn đường 'entry' của api để giữ nguyên các bước kiểm tra phiên, khóa ghi và ca bán hàng.
function editEntry_(token,x){
  entry_=editLine_;
  return api(token,'entry',x);
}
// Nội dung trước khi sửa được nối vào cuối mô tả, giống cách ghi khi hủy. Ngày đổi được, loại thu/chi thì không.
function editLine_(db,x){
  settleFix_(db);
  const a=rows_(db,G.ledger),i=a.findIndex(r=>r[0]===key_(x.id)),r=a[i],e=G.e;
  check_(r&&!r[8]&&['INCOME','EXPENSE'].includes(r[3]),e.cannot);
  check_(r[9]==='VALID',e.voided);
  const text=r[5] instanceof Date?r[5].toISOString():String(r[5]),cut=text.search(/ \[Edited \d{4}-\d\d-\d\d /),desc=cut<0?text:text.slice(0,cut);
  const day=fmt_(r[1]),to=x.day||day,now=[r[4],desc,r[6],r[7]],next=[x.category,str_(x.note,300,true),amount_(x.amount,0.01),x.method];
  const same=JSON.stringify(now)===JSON.stringify(next);
  if(same&&to===day)return true;
  // Bản app cũ không gửi ngày: ngày giữ nguyên.
  check_(JSON.stringify(x.old)===JSON.stringify(now)&&(!x.day||x.oldDay===day),e.stale);
  check_((next[0]===now[0]||CATS[r[3]].includes(next[0]))&&[CASH,BANK].includes(next[3]),e.check);
  const shifts=shiftList_(db),was=r[10],ids=[closedAt_(shifts,was)];
  if(to!==day){
    check_(+date_(to)<=+date_(saleDay_(db))&&+date_(to)>Date.now()-400*86400000,e.day);
    // Giữ giờ trong ngày, chỉ đổi ngày. Cột cuối quyết định khoản này nằm trong ca nào, nên phải nằm trong giờ mở của ca ngày đó.
    const at=Math.min(Date.now(),+date_(to)+(r[2] instanceof Date?+r[2]-+date_(day):0)),s=shifts.filter(s=>s.day===to).pop();
    r[1]=date_(to);r[2]=new Date(at);r[10]=new Date(s?Math.max(+s.open,Math.min(at,s.end?+s.end:Date.now())):at);
    periods_(db,[to]);
  }
  r[4]=next[0];r[6]=next[2];r[7]=next[3];
  r[5]=next[1]+(cut<0?'':text.slice(cut))+' ['+e.edited+' '+stamp_(new Date())+' • '+e.was+': '+[now[2],now[3],now[0],now[1],...(to===day?[]:[e.dayWas+' '+fmt_(date_(day),'dd/MM/yyyy')])].join(' • ')+']';
  check_(r[5].length<20000);
  // Ca đã chốt lưu sẵn con số, nên phải tính lại nếu khoản này rời khỏi hoặc vào ca đó.
  if(to!==day||next[0]!==now[0]||next[2]!==now[2]||next[3]!==now[3]){
    const line=(d,v)=>[fmt_(date_(d),'dd/MM'),v[3],G.money(v[2])].join(' ');
    ids.push(closedAt_(shifts,r[10]));markFix_(ids,(r[3]==='INCOME'?e.income:e.expense)+' "'+next[1].replace(/\s+/g,' ').slice(0,60)+'" · '+line(day,now)+' → '+line(to,next));
  }
  commit_(db,[[G.ledger,i+2,[r]]]);settleFix_(db);return true;
}
// Khoản vừa đổi ngày nằm đúng ngày của nó. Trước 02:00 vẫn là ngày bán hàng hôm trước nên xếp sau cùng.
function byDay_(a){
  const k=v=>v.day+(v.time<'02:00'?'1':'0')+v.time;
  return a.map((v,i)=>[k(v),i,v]).sort((x,y)=>x[0]<y[0]?1:x[0]>y[0]?-1:x[1]-y[1]).map(v=>v[2]);
}
// ----- Đổi phương thức của hóa đơn đã trả -----
// Chỉ đổi khoản trả ban đầu: khoản thu thêm hay hoàn lại khi sửa đơn là dòng riêng trong thu chi. Phương thức cũ lưu thành một dòng METHOD trong bảng sửa đơn.
function changeMethod_(db,x){
  settleFix_(db);
  const id=key_(x.id),key=key_(x.key),e=G.e;check_([CASH,BANK].includes(x.to),e.check);
  const {r,i,o}=near_({ids:[id],items:()=>[id],sure:true},()=>{const a=rows_(db,G.orders),i=a.findIndex(r=>r[0]===id);check_(i>=0,e.gone);return {r:a[i],i,o:detail_(db,id)}});
  if(r[10]===x.to||revisions_(db).some(v=>v[0]===key))return o;
  check_(r[14]==='COMMITTED'&&r[13]==='PAID'&&!o.pending,e.notPaid);check_(r[10]===x.from,e.staleBill);
  const now=new Date(),was={from:r[10],to:x.to,cash:r[11],change:r[12],changeMethod:r[19]};
  r[10]=x.to;r[11]=x.to===CASH?r[9]:'';r[12]=x.to===CASH?0:'';r[18]=now;r[19]='';
  if(!db.getSheetByName(REV))db.insertSheet(REV);
  const s=sheet_(db,REV);if(!s.getLastRow())put_(db,REV,1,[HEAD[REV].split('|')]);
  markFix_([closedAt_(shiftList_(db),r[4])],e.bill+' #'+r[1]+' · '+G.money(r[9])+' · '+was.from+' → '+x.to);
  commit_(db,[[G.orders,i+2,[r]],[REV,s.getLastRow()+1,[[key,id,o.version,r[9],r[9],JSON.stringify(was),'METHOD',now,now,x.to]]]]);
  settleFix_(db);return detail_(db,id);
}
// ----- Sửa bill của ngày cũ -----
// Khoản thu thêm hay hoàn lại thuộc ngày bán và ca đã thu tiền của bill đó, không phải ngày đang sửa. Giờ sửa thật được ghi ở cuối mô tả.
function backdate_(db,steps){
  const step=steps.find(s=>s[0]===G.ledger);if(!step)return steps;
  const row=step[2][0],o=rows_(db,G.orders).find(r=>r[0]===row[8]),e=G.e;
  if(!o||!(o[3] instanceof Date&&o[4] instanceof Date)||fmt_(o[3])===fmt_(row[1]))return steps;
  row[5]+=' · '+e.doneAt+' '+fmt_(row[10],'HH:mm dd/MM/yyyy');row[1]=date_(fmt_(o[3]));row[2]=o[4];row[10]=o[4];
  markFix_([closedAt_(shiftList_(db),o[4])],e.bill+' #'+o[1]+' '+e.changed+' · '+(row[3]==='INCOME'?'+':'−')+G.money(row[6])+' '+row[7]);
  return steps;
}
// Chỉ có hiệu lực trong lần gọi này. Gọi sau nearSetup_ để phần tính lại ca vẫn đọc đủ bảng.
function backSetup_(){
  const settle=settle_;
  settle_=(db,x)=>{
    settleFix_(db);const commit=commit_;let o;commit_=(d,steps)=>commit(d,backdate_(d,steps));
    try{o=settle(db,x)}finally{commit_=commit}
    settleFix_(db);return o;
  };
}
// ----- Tính lại ca đã chốt -----
// Dòng ca đã chốt và phiếu chốt là số lưu sẵn. Sửa một khoản thuộc ca đó thì tính lại từ bảng đơn và thu chi. Tiền đã đếm giữ nguyên.
// Việc cần làm được ghi vào thuộc tính shiftFix trước khi sửa, nên lỡ đứt giữa chừng thì lần sau làm nốt.
function shiftList_(db){
  const s=sheet_(db,SHIFT_TAB),n=s.getLastRow()-1;
  return n<1?[]:s.getRange(2,1,n,5).getValues().filter(r=>r[2] instanceof Date).map(r=>({id:r[0],day:fmt_(r[2]),open:r[2],end:r[4]!==G.open&&r[3] instanceof Date?r[3]:null}));
}
function closedAt_(shifts,t){const s=t instanceof Date&&shifts.find(s=>s.end&&+t>=+s.open&&+t<=+s.end);return s?s.id:null}
function markFix_(ids,note){
  const list=[...new Set(ids.filter(Boolean))];
  if(list.length)props_().setProperty('shiftFix',JSON.stringify({ids:list,note:fmt_(new Date(),'HH:mm dd/MM/yyyy')+' · '+note}));
}
function settleFix_(db){
  const p=props_(),raw=p.getProperty('shiftFix');if(!raw)return;
  const f=JSON.parse(raw),s=sheet_(db,SHIFT_TAB),n=s.getLastRow()-1,orders=rows_(db,G.orders),ledger=rows_(db,G.ledger);
  if(n>0)s.getRange(2,1,n,5).getValues().forEach((row,i)=>{
    if(!f.ids.includes(row[0])||row[4]===G.open||!(row[2] instanceof Date&&row[3] instanceof Date))return;
    const line=i+2,t=shiftTotals_(orders,ledger,row[2],row[3]);
    // J:L và O:V. Cột chưa trả lúc chốt giữ nguyên.
    s.getRange(line,10,1,3).setValues([t.slice(4,7)]);s.getRange(line,15,1,8).setValues([t.slice(0,8)]);SpreadsheetApp.flush();
    fixSlip_(db,s,line,row,t,orders,ledger,f.note);
  });
  SpreadsheetApp.flush();p.deleteProperty('shiftFix');
}
function figures_(db,row,orders,ledger,totals){
  let outsideRevenue=0,extraRevenue=0;
  for(const r of ledger)if(r[9]==='VALID'&&r[3]==='INCOME'&&r[10] instanceof Date&&r[10]>=row[2]&&r[10]<=row[3]){if(r[8])extraRevenue+=r[6];else if(r[4]===G.e.outside)outsideRevenue+=r[6]}
  const d=report_(db,'day',orders,ledger,fmt_(row[2]));
  return {totals,dayCount:d.count,posRevenue:d.sales-d.outside,dayOutside:d.outside,outsideRevenue,extraRevenue};
}
function fixSlip_(db,s,line,row,totals,orders,ledger,note){
  const t=G.t,day=fmt_(row[2]),auto=row[4]===G.auto;let b=balances_(db,day);
  // Ngày tự đóng: tiền cuối ngày là số tính ra nên đổi theo. Ngày chốt tay: số đã đếm không đổi, chỉ phần chênh lệch đổi.
  if(auto&&b[6]!==null&&b[2]!==b[6]){
    const key='balance.'+day,p=props_(),v=validBalance_(b[6])?b[6]:null,a=JSON.parse(p.getProperty(key)||'[null,null,null,null]'),d=dailyRow_(db,day);
    d.s.getRange(d.i,11).setValue(v===null?'':v);a[2]=v;p.setProperty(key,JSON.stringify(a));b=balances_(db,day);
  }
  const col=slipColumn_(s),old=slipLines_(String(s.getRange(line,col).getValue()));if(!old.length)return;
  const keep=[t.day,t.open,t.close,t.unpaid],fresh=new Map(slipLines_(slipText_(row,row[3],figures_(db,row,orders,ledger,totals),auto?null:b,'','')).filter(v=>!keep.includes(v[0])));
  const drop=auto?[t.openCash,t.autoCash,t.expCash,t.counted,t.check,t.see,t.fixed]:[t.fixed],done=old.filter(v=>v[0]===t.fixed);
  const out=old.filter(v=>!drop.includes(v[0])).map(v=>fresh.has(v[0])?[v[0],fresh.get(v[0])]:v);
  if(auto)out.push(...autoLines_(db,orders,day,totals,b));
  if(!done.some(v=>v[1]===note))done.push([t.fixed,note]);
  putSlip_(s,line,col,[...out,...done].map(v=>v.join(': ')).join('\n'));
}
// Báo cáo của một ngày đã qua, chỉ đọc. Dùng lại report_ của Mã.gs, chỉ thay ngày trong lần gọi này.
function dayReport_(token,x){
  check_(x.period==='day');date_(x.day);
  const today=saleDay_;
  saleDay_=db=>{check_(x.day<=today(db),'There is no report for this day yet.');return x.day};
  const r=api(token,'report',{period:'day'});
  const db=SpreadsheetApp.openById(props_().getProperty('db'));
  r.balances=savedBalances_(db,x.day);
  if(r.balances&&autoDay_(db,x.day)){r.auto=true;r.balances=uncounted_(r.balances)}
  return r;
}
// balances_ tạo dòng mới khi thiếu, nên ngày cũ đọc thẳng từ bảng, không ghi gì.
function savedBalances_(db,day){
  const s=sheet_(db,'Daily_Reports'),n=s.getLastRow()-1;
  if(n<1||s.getRange('I1').getValue()!==BALANCE_HEAD[0])return null;
  const i=s.getRange(2,1,n,1).getValues().findIndex(r=>r[0] instanceof Date&&fmt_(r[0])===day);
  return i<0?null:s.getRange(i+2,9,1,10).getValues()[0].map(v=>typeof v==='number'?v:null);
}
// ----- Chỉ đọc phần cần dùng -----
// Bình thường rows_ đọc cả trang từ ngày đầu. Ở đây chỉ đọc đủ cột cho NEAR dòng cuối; phần cũ hơn chỉ đọc một cột để tìm đúng dòng cần.
// Mảng trả về vẫn đủ độ dài, dòng không đọc là dòng trống, nên số thứ tự dòng không đổi.
// Chỉ dùng trong các hàm bọc ở nearSetup_. Chốt ca, tự chốt, xóa bill và bảng món vẫn đọc đủ như cũ.
const NEAR=400;
let nearOn_=false;
function near_(plan,fn){
  if(nearOn_)return fn();
  const full=rows_,got={},orders=db=>got.o||(got.o=nearOrders_(db,plan));nearOn_=true;
  rows_=(db,n)=>n===G.orders?orders(db):n===G.items&&plan.items?got.i||(got.i=nearItems_(db,new Set(plan.items(orders(db))),plan.sure)):full(db,n);
  try{return fn()}finally{rows_=full;nearOn_=false}
}
function tail_(db,n){
  const s=sheet_(db,n),w=HEAD[n].split('|').length,count=Math.max(0,s.getLastRow()-1),from=Math.max(0,count-NEAR);
  const rows=Array(count).fill(Object.freeze(Array(w).fill(''))),read=(a,b)=>s.getRange(a+2,1,b-a,w).getValues().forEach((r,i)=>{rows[a+i]=r});
  if(count)read(from,count);
  return {rows,from,hit:new Set(),
    find(c,ok){s.getRange(2,c+1,from,1).getValues().forEach((r,i)=>{if(ok(r[0]))this.hit.add(i)})},
    // Đọc các dòng tìm được, gộp dòng gần nhau để ít lần đọc.
    take(){
      const a=[...this.hit].sort((x,y)=>x-y);let gap=30,runs;
      do{runs=[];for(const i of a){const l=runs[runs.length-1];if(l&&i-l[1]<=gap)l[1]=i;else runs.push([i,i])}gap*=3}while(runs.length>8);
      for(const [x,y] of runs)read(x,y+1);return rows;
    }};
}
const within_=(v,[a,b])=>v instanceof Date&&+v>=a&&+v<b;
function nearOrders_(db,plan){
  const t=tail_(db,G.orders);if(!t.from)return t.rows;
  const near=t.rows.slice(t.from).filter(r=>r[0]),lack=(c,list)=>list.filter(v=>v&&!near.some(r=>r[c]===v));
  const ids=lack(0,plan.ids||[]),keys=lack(16,plan.key?[plan.key]:[]);
  if(ids.length)t.find(0,v=>ids.includes(v));
  if(keys.length)t.find(16,v=>keys.includes(v));
  const day=typeof plan.day==='function'?plan.day(db):plan.day;
  if(day){
    // Dòng ghi theo thứ tự thời gian: dòng đầu của phần cuối đã là ngày trước đó thì ngày cần xem nằm trọn trong phần cuối. Trang bị sắp xếp lại bằng tay thì tìm cả cột.
    const span=[+date_(day),+date_(day)+86400000],first=near[0],sorted=near.every((r,i)=>r[17] instanceof Date&&(!i||+r[17]>=+near[i-1][17]));
    if(!(sorted&&first&&first[2] instanceof Date&&+first[2]<span[0]))t.find(2,v=>within_(v,span));
  }
  if(plan.paid)t.find(3,v=>within_(v,plan.paid));
  if(plan.unpaid)t.find(13,v=>v==='UNPAID');
  return t.take();
}
// Món của một đơn luôn được ghi liền nhau trong một lần. sure: luôn tìm cả cột, dùng khi sửa hoặc xem một đơn.
function nearItems_(db,ids,sure){
  const t=tail_(db,G.items);if(!t.from||!ids.size)return t.rows;
  const near=t.rows.slice(t.from).filter(r=>r[1]),have=new Set(near.slice(near.findIndex(r=>r[1]!==near[0][1])).map(r=>r[1]));
  const need=new Set([...ids].filter(id=>sure||!have.has(id)));
  if(need.size)t.find(1,v=>need.has(v));
  return t.take();
}
function span_(day,unit){
  const y=+day.slice(0,4),m=+day.slice(5,7),at=(y,m)=>+date_((y+Math.floor((m-1)/12))+'-'+String((m-1)%12+1).padStart(2,'0')+'-01');
  if(unit==='day')return [+date_(day),+date_(day)+86400000];
  if(unit==='month')return [at(y,m),at(y,m+1)];
  if(unit==='quarter'){const q=Math.floor((m-1)/3)*3+1;return [at(y,q),at(y,q+3)]}
  return [at(y,1),at(y+1,1)];
}
function pagePlan_(x,shift){
  const day=x.prior||!shift.row?'':x.day||fmt_(shift.row[2]);
  return {day,unpaid:true,items:o=>o.filter(r=>r[0]&&(day?within_(r[2],span_(day,'day')):r[13]==='UNPAID')).map(r=>r[0])};
}
const todayPlan_=()=>{let day='';return {day:db=>day=fmt_(lastShift_(db).row[2]),items:o=>o.filter(r=>r[0]&&r[2] instanceof Date&&fmt_(r[2])===day).map(r=>r[0])}};
// Chỉ có hiệu lực trong lần gọi này của app.
function nearSetup_(){
  const wrap=(f,plan)=>(...a)=>near_(plan(...a),()=>f(...a)),one=id=>({ids:[id],items:()=>[id],sure:true}),report=report_;
  const latest=latest_;
  latest_=(o,revs)=>{const log=revs.filter(r=>r[1]===o.id&&r[6]==='METHOD').map(r=>{const v=JSON.parse(r[5]);return {at:fmt_(r[7],'HH:mm dd/MM/yyyy'),from:v.from,to:v.to}});return log.length?{...latest(o,revs),paidLog:log}:latest(o,revs)};
  order_=wrap(order_,(db,x)=>({ids:[x.id],key:x.key,sure:true,items:o=>o.filter(r=>r[0]&&(r[0]===x.id||r[16]===x.key)).map(r=>r[0])}));
  detail_=wrap(detail_,(db,id)=>one(id));
  propose_=wrap(propose_,(db,x)=>one(x.id));
  settle_=wrap(settle_,(db,x)=>one(x.id));
  previewToday_=wrap(previewToday_,(db,id)=>one(id));
  orderPage_=wrap(orderPage_,(db,x,shift)=>pagePlan_(x,shift));
  report_=(db,unit,orders,ledger,date)=>orders?report(db,unit,orders,ledger,date):near_({paid:span_(date||saleDay_(db),unit),unpaid:true},()=>report(db,unit,orders,ledger,date));
  priorDue_=(db,shift)=>near_({unpaid:true},()=>{
    const today=shiftDate_(shift),out={count:0,amount:0};
    for(const r of rows_(db,G.orders))if(r[13]==='UNPAID'&&r[14]==='COMMITTED'&&r[2] instanceof Date&&fmt_(r[2])<today){out.count++;out.amount+=r[9]}
    return out;
  });
}
// ----- Máy đang dùng -----
// App tự báo tên máy, phiên bản và số đơn chưa gửi. Mỗi máy một thuộc tính dev.<mã máy>, không ghi vào sheet. Máy im hơn 7 ngày thì bỏ.
function beat_(token,d){
  const k=deviceKey_(token);
  check_(d&&/^[a-f0-9-]{36}$/.test(d.id)&&[d.q,d.b].every(n=>Number.isInteger(n)&&n>=0&&n<10000));
  // Máy này vừa đăng nhập lại: phiên cũ của nó không còn ai dùng thì bỏ, để danh sách không có máy ma.
  const p=props_();let was=null;try{was=JSON.parse(p.getProperty('dev.'+d.id))}catch(e){}
  if(was&&was.k!==k&&deviceSessions_().some(s=>s.k===was.k))locked_(()=>dropSession_(was.k));
  p.setProperty('dev.'+d.id,JSON.stringify({k,n:str_(d.n,24,true),v:str_(d.v,24),q:d.q,b:d.b,t:Date.now()}));return true;
}
function devices_(token){
  session_(token);
  const p=props_(),all=p.getProperties(),mine=deviceKey_(token),recs=[],now=Date.now();
  for(const key in all)if(key.startsWith('dev.')){
    let r=null;try{r=JSON.parse(all[key])}catch(e){}
    if(r&&now-r.t<7*86400000)recs.push(r);else p.deleteProperty(key);
  }
  recs.sort((a,b)=>b.t-a.t);
  const row=(r,s)=>({id:s?s.k:'',name:r?r.n:'',v:r?r.v:'',q:r?r.q:0,bad:r?r.b:0,told:r?r.t:0,at:Math.max(r?r.t:0,s?s.at:0),on:!!s,me:!!s&&s.k===mine});
  const live=deviceSessions_(),used=new Set(),list=live.map(s=>{const r=recs.find(r=>r.k===s.k);if(r)used.add(r);return row(r,s)});
  for(const r of recs)if(!used.has(r))list.push(row(r,null));
  return {now,max:MAX_DEVICES,list:list.sort((a,b)=>b.me-a.me||b.on-a.on||b.at-a.at)};
}
// Không ghi là vừa dùng: máy chỉ để mở app vẫn tính theo lần bấm cuối khi chọn máy phải nhường chỗ.
const deviceKey_=token=>{const p=props_(),shift=p.getProperty('sessionShift'),k=typeof token==='string'?hash_(shift+':'+token):'';check_(registerSessions_(p,shift,Date.now()).some(v=>v.digest===k),'SESSION: Please unlock again.');return k.slice(0,16)};
function deviceSessions_(){
  const p=props_(),list=registerSessions_(p,p.getProperty('sessionShift'),Date.now());let seen={};
  try{seen=CacheService.getScriptCache().getAll(list.map(v=>'seen.'+v.digest))||{}}catch(e){}
  return list.map(v=>({k:v.digest.slice(0,16),at:Number(seen['seen.'+v.digest])||v.at||0}));
}
function kick_(token,id){return locked_(()=>{
  session_(token);check_(typeof id==='string'&&id.length===16&&id!==deviceKey_(token),'This device cannot be signed out here.');
  dropSession_(id);return true;
})}
function dropSession_(id){const p=props_();p.setProperty('session',JSON.stringify(registerSessions_(p,p.getProperty('sessionShift'),Date.now()).filter(v=>v.digest.slice(0,16)!==id)))}
// ----- Tiền đầu ngày: sửa được một lần mỗi ngày bán hàng -----
// Số đã nhập vẫn khóa như cũ. Lần sửa duy nhất được ghi lại trong thuộc tính openFix và ghi chú của ô.
function openFix_(day){let f=null;try{f=JSON.parse(props_().getProperty('openFix'))}catch(e){}return f&&f.day===day?f:null}
function fixOpening_(db,x){
  const p=props_(),day=saleDay_(db),key='balance.'+day,a=JSON.parse(p.getProperty(key)||'[null,null,null,null]'),f=openFix_(day);
  check_(x.day===day&&validBalance_(x.amount),'Check the business day and the amount.');
  if(!f||f.to!==x.amount){
    check_(!f,'The opening cash was already corrected once today.');
    check_(a[0]!==null&&a[0]===x.old,'The opening cash has changed. Reopen Reports.');
    check_(x.amount!==x.old,'Enter a different amount.');
    a[0]=php_(x.amount);p.setProperties({[key]:JSON.stringify(a),openFix:JSON.stringify({day,from:x.old,to:a[0],at:fmt_(new Date(),'HH:mm')})});
  }
  const values=balances_(db,day),now=openFix_(day),s=sheet_(db,G.daily);
  const i=s.getRange(2,1,s.getLastRow()-1,1).getValues().findIndex(r=>r[0] instanceof Date&&fmt_(r[0])===day);
  if(i>=0)s.getRange(i+2,9).setNote('Corrected '+now.at+' '+day+', was '+G.money(now.from));
  return {day,values,fix:now};
}
function reply_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON)}
function doPost(e){
  try{
    const {fn,args}=JSON.parse(e.postData.contents);
    check_(Object.prototype.hasOwnProperty.call(REMOTE,fn)&&Array.isArray(args),'Invalid request.');
    optionsOn_();nearSetup_();backSetup_();
    return reply_({ok:true,result:REMOTE[fn](...args)});
  }catch(err){return reply_({ok:false,error:String(err&&err.message||err)})}
}
