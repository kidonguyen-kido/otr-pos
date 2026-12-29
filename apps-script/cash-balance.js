// ===== OTR: opening / closing balances. Separate file cash-balance.gs in the live script. =====
// Same rules as AURO: each cell is saved once, for the current business day only.
// Daily_Reports: I:L entered by staff, M:R calculated, S = opening time of the current shift.
const BALANCE_HEAD=['Opening cash','Opening bank balance','Closing cash','Closing bank balance','Net cash','Net bank transfers','Expected cash','Expected bank balance','Cash difference','Bank difference','Current shift opened'];
// Safe to run again: only writes headers, formats and formulas in I:S, never an entered amount.
function setupBalances(){
  const db=SpreadsheetApp.openById(props_().getProperty('db'));
  locked_(()=>{
    recover_(db);
    const s=sheet_(db,'Daily_Reports');
    if(s.getMaxColumns()<19)s.insertColumnsAfter(s.getMaxColumns(),19-s.getMaxColumns());
    const h=s.getRange('I1:S1'),old=h.getValues()[0];
    check_(old.every((v,i)=>v===''||v===BALANCE_HEAD[i]),'Columns I:S of Daily_Reports are already in use.');
    h.setValues([BALANCE_HEAD]).setBackground('#2b64cd').setFontColor('#ffffff').setFontWeight('bold');
    s.setColumnWidths(9,11,175);
    s.getRange('I2:R').setNumberFormat(MONEY);
    s.getRange('I2:L').setBackground('#fff5d3').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(0,999999999999).setAllowInvalid(false).build());
    s.getRange('I1:L1').setNote('Enter each amount once. Zero is locked too.');
    s.getRange('Q1:R1').setNote('Actual closing balance minus expected balance (opening + net flow of the shift).');
    s.hideColumns(19);
    if(s.getLastRow()>1)balanceLines_(s,2,s.getLastRow()-1);
    SpreadsheetApp.flush();
  });
}
function balanceLines_(s,start,count){
  s.getRange(start,13,count,7).setFormulas(Array.from({length:count},(_,j)=>{
    const i=start+j,sh=c=>"'Business day'!"+c+'$2:'+c;
    function net(method,col){
      const sum=(tab,c,time,criteria)=>'SUMIFS('+tab+'!'+c+'$2:'+c+';'+[time,'">="&S'+i,...criteria].map((v,k)=>k%2?v:tab+'!'+v+'$2:'+v).join(';')+')';
      const order=(c,m,v)=>['PAID','REFUNDED'].map(status=>sum('Orders',c,'E',['O','"COMMITTED"','N','"'+status+'"',m,'"'+v+'"'])).join('+');
      const ledger=d=>sum('Transactions','G','K',['J','"VALID"','D','"'+d+'"','H','"'+method+'"']);
      return '=ROUND(SUMIF('+sh('B')+';A'+i+';'+sh(col)+')+IF(S'+i+'=0;0;'+order('J','K',method)+'+'+order('M','K',method)+'-('+order('M','T',method)+(method===CASH?'+'+order('M','T',''):'')+')+'+ledger('INCOME')+'-'+ledger('EXPENSE')+'-'+ledger('REFUND')+');2)';
    }
    const calc=(a,op,b)=>'=IF(COUNT('+a+i+';'+b+i+')=2;ROUND('+a+i+op+b+i+';2);"")';
    return [net(CASH,'K'),net(BANK,'L'),calc('I','+','M'),calc('J','+','N'),calc('K','-','O'),calc('L','-','P'),'=SUMIFS('+sh('C')+';'+sh('B')+';A'+i+';'+sh('E')+';"Open")'];
  }));
}
function validBalance_(v){return Number.isFinite(v)&&v>=0&&v<1e12&&Math.abs(php_(v)-v)<0.000001}
function syncBalances_(s,row,day,x){
  const p=props_(),key='balance.'+day,old=p.getProperty(key),a=JSON.parse(old||'[null,null,null,null]');
  const range=s.getRange(row,9,1,4),v=range.getValues()[0],f=range.getFormulas()[0];
  for(let k=0;k<4;k++)if(a[k]===null&&!f[k]&&validBalance_(v[k]))a[k]=php_(v[k]);
  const conflict=x&&a[x.index]!==null&&a[x.index]!==x.amount;
  if(x&&!conflict)a[x.index]=x.amount;
  if(a.some(n=>n!==null)&&JSON.stringify(a)!==old)p.setProperty(key,JSON.stringify(a));
  let changed=false;
  a.forEach((n,k)=>{if(f[k]||v[k]!==(n===null?'':n)){s.getRange(row,9+k).setValue(n===null?'':n);changed=true}});
  if(changed)SpreadsheetApp.flush();
  check_(!conflict,'This balance was already saved. Reopen Reports.');
  return s.getRange(row,9,1,10).getValues()[0].map(n=>typeof n==='number'?n:null);
}
function balances_(db,day,x){
  if(x)check_(x.day===day&&[0,1,2,3].includes(x.index)&&validBalance_(x.amount),'Check the business day and the amount.');
  const s=sheet_(db,'Daily_Reports');
  check_(s.getRange('I1').getValue()===BALANCE_HEAD[0],'Balances are not set up yet.');
  const find=()=>s.getLastRow()<2?-1:s.getRange(2,1,s.getLastRow()-1,1).getValues().findIndex(r=>r[0] instanceof Date&&fmt_(r[0])===day);
  let i=find();
  if(i<0){props_().deleteProperty('periodsReady');periods_(db,[day]);i=find()}
  check_(i>=0,'Daily report row is missing.');
  // The old web version can add the day's row without these formulas.
  if(!s.getRange(i+2,13).getFormula()){balanceLines_(s,i+2,1);SpreadsheetApp.flush()}
  return syncBalances_(s,i+2,day,x);
}
// Keeps saved balances locked when someone edits the sheet by hand.
function onEdit(e){
  if(!e||!e.range||e.source.getId()!==props_().getProperty('db'))return;
  const r=e.range,s=r.getSheet();
  if(s.getName()!=='Daily_Reports'||r.getColumn()>12||r.getLastColumn()<9)return;
  locked_(()=>{
    for(let i=Math.max(2,r.getRow());i<=Math.min(r.getLastRow(),s.getLastRow());i++){
      const day=s.getRange(i,1).getValue();
      if(day instanceof Date)syncBalances_(s,i,fmt_(day));
    }
  });
}
