// ===== Cổng cho app OTR trên điện thoại. Nằm trong tệp app-gateway.gs riêng. =====
// App chỉ gọi được các hàm dưới đây, vẫn phải có PIN (riêng pulse chỉ trả lời có gì mới hay không). Bản web cũ đã tắt: doGet chỉ trả về một dòng chữ.
// Trả chữ thường, không trả HTML, để trang này không gọi được google.script.run. Muốn mở lại: return oldWeb_().
function doGet(){
  return ContentService.createTextOutput('The web version is closed. Please use the app: https://kidonguyen-kido.github.io/otr-pos/');
}
const REMOTE={
  openCounter:pin=>openCounter(pin),
  api:(token,action,data)=>{
    if(action==='report'&&data&&data.day)return dayReport_(token,data);
    if(action==='making')return making_(token);
    if(action==='made')return made_(token,data);
    if(action==='editEntry')return editEntry_(token,data);
    if(!ORDER_WRITES.includes(action))return api(token,action,data);
    try{return api(token,action,data)}finally{pulse_()}
  },
  pulse:rev=>typeof rev==='string'&&CacheService.getScriptCache().get('pulse')===rev,
  closeShift:(token,pin,expected)=>closeShift(token,pin,expected),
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
  check_(row[4]==='Open'&&row[0]===login.shift,'SESSION: Shift closed.');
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
// Sửa một khoản thu chi đã ghi. Mượn đường 'entry' của api để giữ nguyên các bước kiểm tra phiên, khóa ghi và ca bán hàng.
function editEntry_(token,x){
  entry_=editLine_;
  return api(token,'entry',x);
}
// Nội dung trước khi sửa được nối vào cuối mô tả, giống cách ghi khi hủy. Ngày giờ và loại thu/chi không đổi.
function editLine_(db,x){
  const a=rows_(db,'Transactions'),i=a.findIndex(r=>r[0]===key_(x.id)),r=a[i];
  check_(r&&!r[8]&&['INCOME','EXPENSE'].includes(r[3]),'This entry cannot be edited.');
  check_(r[9]==='VALID','This entry was voided.');
  const text=r[5] instanceof Date?r[5].toISOString():String(r[5]),cut=text.search(/ \[Edited \d{4}-\d\d-\d\d /),desc=cut<0?text:text.slice(0,cut);
  const now=[r[4],desc,r[6],r[7]],next=[x.category,str_(x.note,300,true),amount_(x.amount,0.01),x.method];
  if(JSON.stringify(now)===JSON.stringify(next))return true;
  check_(JSON.stringify(x.old)===JSON.stringify(now),'This entry was changed on another device. Refresh and try again.');
  check_((next[0]===now[0]||CATS[r[3]].includes(next[0]))&&[CASH,BANK].includes(next[3]),'Check the category and the method.');
  if(next[2]!==now[2]||next[3]!==now[3]){
    // Tiền của ca đã chốt đã được đếm và lưu lại, nên không đổi số tiền hay phương thức nữa.
    const s=sheet_(db,SHIFT_TAB),open=s.getRange(s.getLastRow(),3).getValue();
    check_(r[10] instanceof Date&&open instanceof Date&&+r[10]>=+open,'The shift of this entry is closed. Only its category and description can be changed.');
  }
  r[4]=next[0];r[6]=next[2];r[7]=next[3];
  r[5]=next[1]+(cut<0?'':text.slice(cut))+' [Edited '+stamp_(new Date())+' • was: '+[now[2],now[3],now[0],now[1]].join(' • ')+']';
  check_(r[5].length<20000);
  commit_(db,[['Transactions',i+2,[r]]]);return true;
}
// Báo cáo của một ngày đã qua, chỉ đọc. Dùng lại report_ của Mã.gs, chỉ thay ngày trong lần gọi này.
function dayReport_(token,x){
  check_(x.period==='day');date_(x.day);
  const today=saleDay_;
  saleDay_=db=>{check_(x.day<=today(db),'There is no report for this day yet.');return x.day};
  const r=api(token,'report',{period:'day'});
  r.balances=savedBalances_(SpreadsheetApp.openById(props_().getProperty('db')),x.day);
  return r;
}
// balances_ tạo dòng mới khi thiếu, nên ngày cũ đọc thẳng từ bảng, không ghi gì.
function savedBalances_(db,day){
  const s=sheet_(db,'Daily_Reports'),n=s.getLastRow()-1;
  if(n<1||s.getRange('I1').getValue()!==BALANCE_HEAD[0])return null;
  const i=s.getRange(2,1,n,1).getValues().findIndex(r=>r[0] instanceof Date&&fmt_(r[0])===day);
  return i<0?null:s.getRange(i+2,9,1,10).getValues()[0].map(v=>typeof v==='number'?v:null);
}
function reply_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON)}
function doPost(e){
  try{
    const {fn,args}=JSON.parse(e.postData.contents);
    check_(Object.prototype.hasOwnProperty.call(REMOTE,fn)&&Array.isArray(args),'Invalid request.');
    return reply_({ok:true,result:REMOTE[fn](...args)});
  }catch(err){return reply_({ok:false,error:String(err&&err.message||err)})}
}
