// ===== Cổng cho app OTR trên điện thoại. Nằm trong tệp app-gateway.gs riêng. =====
// App chỉ gọi được 5 hàm dưới đây, vẫn phải có PIN. Bản web cũ đã tắt: doGet chỉ trả về một dòng chữ.
// Trả chữ thường, không trả HTML, để trang này không gọi được google.script.run. Muốn mở lại: return oldWeb_().
function doGet(){
  return ContentService.createTextOutput('The web version is closed. Please use the app: https://kidonguyen-kido.github.io/otr-pos/');
}
const REMOTE={
  openCounter:pin=>openCounter(pin),
  api:(token,action,data)=>api(token,action,data),
  closeShift:(token,pin,expected)=>closeShift(token,pin,expected),
  changePin:(token,oldPin,newPin)=>changePin(token,oldPin,newPin),
  logout:token=>logout(token)
};
function reply_(v){return ContentService.createTextOutput(JSON.stringify(v)).setMimeType(ContentService.MimeType.JSON)}
function doPost(e){
  try{
    const {fn,args}=JSON.parse(e.postData.contents);
    check_(Object.prototype.hasOwnProperty.call(REMOTE,fn)&&Array.isArray(args),'Invalid request.');
    return reply_({ok:true,result:REMOTE[fn](...args)});
  }catch(err){return reply_({ok:false,error:String(err&&err.message||err)})}
}
