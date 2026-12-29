// ===== Cổng cho app OTR trên điện thoại. Nằm trong tệp app-gateway.gs riêng. =====
// App chỉ gọi được 5 hàm dưới đây, vẫn phải có PIN. Bản web cũ đã tắt: doGet chỉ trả về một dòng chữ.
// Trả chữ thường, không trả HTML, để trang này không gọi được google.script.run. Muốn mở lại: return oldWeb_().
function doGet(){
  return ContentService.createTextOutput('The web version is closed. Please use the app: https://kidonguyen-kido.github.io/otr-pos/');
}
const REMOTE={
  openCounter:pin=>openCounter(pin),
  api:(token,action,data)=>action==='report'&&data&&data.day?dayReport_(token,data):api(token,action,data),
  closeShift:(token,pin,expected)=>closeShift(token,pin,expected),
  changePin:(token,oldPin,newPin)=>changePin(token,oldPin,newPin),
  logout:token=>logout(token)
};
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
