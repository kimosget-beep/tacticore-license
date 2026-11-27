// TACTICORE license server — issues the program's native v3 ONLA codes (package + features + device-bound),
// plus online short-code activation, device-lock (bind-on-first-use), remote kill, and a server-tracked trial.
// Node built-in http only — no dependencies. The signing private key lives here only (env SIGN_PRIV_JWK).
const http=require('http'), crypto=require('crypto'), fs=require('fs'), path=require('path'), url=require('url');

const PORT=process.env.PORT||8799;
const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const ADMIN_PASS=process.env.ADMIN_PASS||'changeme';
const TRIAL_HOURS=+(process.env.TRIAL_HOURS||48);
try{fs.mkdirSync(DATA_DIR,{recursive:true});}catch(e){}

// ---- signing key: the program verifies v3 codes with THIS key's public half (embedded in the program) ----
const KEYFILE=path.join(DATA_DIR,'server-keys.json');
let privKey,pubJwk;
(function initKeys(){
  if(process.env.SIGN_PRIV_JWK){
    try{const priv=JSON.parse(process.env.SIGN_PRIV_JWK);privKey=crypto.createPrivateKey({key:priv,format:'jwk'});pubJwk={kty:priv.kty,crv:priv.crv,x:priv.x,y:priv.y};console.log('using signing key from SIGN_PRIV_JWK env');return;}
    catch(e){console.error('bad SIGN_PRIV_JWK:',e.message);}
  }
  try{const k=JSON.parse(fs.readFileSync(KEYFILE,'utf8'));privKey=crypto.createPrivateKey({key:k.priv,format:'jwk'});pubJwk=k.pub;}
  catch(_){const {publicKey,privateKey}=crypto.generateKeyPairSync('ec',{namedCurve:'P-256'});pubJwk=publicKey.export({format:'jwk'});try{fs.writeFileSync(KEYFILE,JSON.stringify({priv:privateKey.export({format:'jwk'}),pub:pubJwk}));}catch(e){}privKey=privateKey;console.log('generated signing keypair (set SIGN_PRIV_JWK to make it permanent)');}
})();

// ---- stores ----
const DBFILE=path.join(DATA_DIR,'licenses.json');
let DB={}; try{DB=JSON.parse(fs.readFileSync(DBFILE,'utf8'));}catch(_){DB={};}
function save(){try{fs.writeFileSync(DBFILE,JSON.stringify(DB,null,2));}catch(e){console.error('save',e);}}
const TRIALFILE=path.join(DATA_DIR,'trials.json');
let TRIALS={}; try{TRIALS=JSON.parse(fs.readFileSync(TRIALFILE,'utf8'));}catch(_){TRIALS={};}
function saveTrials(){try{fs.writeFileSync(TRIALFILE,JSON.stringify(TRIALS,null,2));}catch(e){console.error('saveTrials',e);}}

// ---- packages (mirror the program's PKG118 / Maker PK) ----
// features bit order: lib=1, top=2, b3d=4, data=8, live=16, output=32
const FEAT={lib:1,top:2,b3d:4,data:8,live:16,output:32};
const ALLFEAT=63;
const PKG={
  starter:{pkg:1,name:'Starter', days:30,  f6:0},
  pro:    {pkg:2,name:'Pro',     days:90,  f6:FEAT.lib},
  advanced:{pkg:3,name:'Advanced',days:180, f6:FEAT.lib|FEAT.top|FEAT.b3d},
  master: {pkg:4,name:'Master',  days:365, f6:ALLFEAT},
  custom: {pkg:9,name:'مخصص',    days:30,  f6:ALLFEAT},
};

// ---- v3 ONLA code (exact format the program's v118 v3Parse118 accepts) ----
const LIC_DAY0=Date.UTC(2024,0,1), DAYMS=864e5;
function todayIdx(){const n=new Date();return Math.floor((Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate())-LIC_DAY0)/DAYMS);}
const b64u=b=>Buffer.from(b).toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const normDev=s=>String(s||'').toUpperCase().replace(/[^0-9A-Z]/g,'');
function devHash(dev){return crypto.createHash('sha256').update('ONLA-DEV|'+normDev(dev)).digest().slice(0,6);}
function utf8cap(s,max){let b=Buffer.from(String(s||''),'utf8');while(b.length>max){s=String(s).slice(0,-1);b=Buffer.from(s,'utf8');}return b;}
function mintV3(dev,pkg,iat,exp,f6,name,pkgName){
  const nb=utf8cap(name,60), pb=utf8cap(pkgName,40), dh=devHash(dev);
  const p=Buffer.alloc(15+nb.length+pb.length);
  p[0]=3;p[1]=pkg&255;p[2]=(iat>>8)&255;p[3]=iat&255;p[4]=(exp>>8)&255;p[5]=exp&255;
  dh.copy(p,6);p[12]=nb.length;nb.copy(p,13);p[13+nb.length]=f6&255;p[14+nb.length]=pb.length;pb.copy(p,15+nb.length);
  const sig=crypto.createSign('SHA256').update(p).sign({key:privKey,dsaEncoding:'ieee-p1363'});
  return 'ONLA-'+b64u(Buffer.concat([p,sig]));
}
function genTC(){return 'TC-'+Array.from({length:4},()=>Math.random().toString(36).slice(2,6).toUpperCase()).join('-');}

function body(req){return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(_){r({})}});});}
function json(res,code,obj){res.writeHead(code,{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-admin-pass','access-control-allow-methods':'GET,POST,OPTIONS'});res.end(JSON.stringify(obj));}
function page(res,file){try{res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(__dirname,'public',file),'utf8'));}catch(e){json(res,404,{err:'not found'});}}

const srv=http.createServer(async(req,res)=>{
  const u=url.parse(req.url,true);
  if(req.method==='OPTIONS')return json(res,200,{});
  if(u.pathname==='/pubkey')return json(res,200,{pub:pubJwk});

  // ----- client: activate a short code on a device (bind-on-first-use) -> returns a device-bound v3 code -----
  if(u.pathname==='/activate'&&req.method==='POST'){
    const {code,device}=await body(req); const L=DB[code];
    if(!L)return json(res,200,{ok:false,reason:'كود غير موجود'});
    if(L.revoked)return json(res,200,{ok:false,reason:'الترخيص ملغي'});
    if(!device)return json(res,200,{ok:false,reason:'رقم الجهاز غير متوفر'});
    const d=normDev(device);
    if(L.device&&normDev(L.device)!==d)return json(res,200,{ok:false,reason:'الكود مربوط بجهاز تاني'});
    if(!L.device){L.device=device;L.activatedAt=Date.now();save();}
    // consume this device's trial (always), so a revoked full user can't fall back to any trial
    {const key=normDev(device);TRIALS[key]={firstSeen:Date.now()-(TRIAL_HOURS+1)*3600000};saveTrials();}
    const iat=todayIdx();
    const exp=L.life?65535:iat+(+L.days||30);
    const onla=mintV3(device,L.pkg,iat,exp,L.f6|0,L.name||'',L.pkgName||'');
    return json(res,200,{ok:true,onla,pkg:L.pkg,pkgName:L.pkgName,f6:L.f6|0,exp,life:!!L.life});
  }
  // ----- client: revoke check (remote kill) -----
  if(u.pathname==='/check'&&req.method==='POST'){
    const {code,device}=await body(req); const L=DB[code];
    if(!L)return json(res,200,{valid:false,reason:'كود غير موجود'});
    if(L.revoked)return json(res,200,{valid:false,revoked:true,reason:'الترخيص ملغي'});
    if(L.device&&device&&normDev(L.device)!==normDev(device))return json(res,200,{valid:false,reason:'جهاز مختلف'});
    return json(res,200,{valid:true});
  }
  // ----- client: server-tracked trial (48h, device, no reset) -> v3 all-features code -----
  if(u.pathname==='/trial'&&req.method==='POST'){
    const {device}=await body(req);
    if(!device)return json(res,200,{ok:false,reason:'no device'});
    const key=normDev(device), now=Date.now();
    let t=TRIALS[key]; if(!t){t={firstSeen:now};TRIALS[key]=t;saveTrials();}
    const endMs=t.firstSeen+TRIAL_HOURS*3600000;
    if(now>endMs)return json(res,200,{ok:false,expired:true,reason:'انتهت الفترة التجريبية'});
    const iat=todayIdx();
    const exp=Math.floor((endMs-LIC_DAY0)/DAYMS); // day-index of trial end
    const onla=mintV3(device,9,iat,exp,ALLFEAT,'','تجربة');
    return json(res,200,{ok:true,onla,exp,endMs});
  }

  // ----- admin -----
  if(u.pathname.startsWith('/admin/')){
    if((req.headers['x-admin-pass']||'')!==ADMIN_PASS)return json(res,401,{err:'unauthorized'});
    if(u.pathname==='/admin/packages')return json(res,200,{packages:PKG,feat:FEAT});
    if(u.pathname==='/admin/create'&&req.method==='POST'){
      const b=await body(req); const base=PKG[b.package]||PKG.custom;
      const code=genTC();
      DB[code]={
        name:b.name||'عميل',
        package:b.package||'custom',
        pkg:base.pkg,
        pkgName:b.pkgName||base.name,
        f6:(b.f6!=null?+b.f6:base.f6)|0,
        days:+b.days||base.days,
        life:!!b.life,
        revoked:false, device:null, created:Date.now()
      };
      save();
      return json(res,200,{ok:true,code});
    }
    if(u.pathname==='/admin/revoke'&&req.method==='POST'){const {code}=await body(req);if(DB[code]){DB[code].revoked=true;save();}return json(res,200,{ok:!!DB[code]});}
    if(u.pathname==='/admin/unrevoke'&&req.method==='POST'){const {code}=await body(req);if(DB[code]){DB[code].revoked=false;save();}return json(res,200,{ok:!!DB[code]});}
    if(u.pathname==='/admin/resetdevice'&&req.method==='POST'){const {code}=await body(req);if(DB[code]){DB[code].device=null;DB[code].activatedAt=null;save();}return json(res,200,{ok:!!DB[code]});}
    if(u.pathname==='/admin/delete'&&req.method==='POST'){const {code}=await body(req);const had=!!DB[code];delete DB[code];save();return json(res,200,{ok:had});}
    if(u.pathname==='/admin/trials')return json(res,200,{hours:TRIAL_HOURS,trials:Object.entries(TRIALS).map(([device,t])=>({device,firstSeen:t.firstSeen,endMs:t.firstSeen+TRIAL_HOURS*3600000}))});
    if(u.pathname==='/admin/trialreset'&&req.method==='POST'){const {device}=await body(req);const k=normDev(device);const had=!!TRIALS[k];delete TRIALS[k];saveTrials();return json(res,200,{ok:had});}
    if(u.pathname==='/admin/list')return json(res,200,{licenses:Object.entries(DB).map(([code,L])=>({code,name:L.name,package:L.package,pkgName:L.pkgName,f6:L.f6,days:L.days,life:!!L.life,revoked:!!L.revoked,device:L.device||null}))});
    return json(res,404,{err:'not found'});
  }

  if(u.pathname==='/'||u.pathname==='/admin')return page(res,'admin.html');
  json(res,404,{err:'not found'});
});
srv.listen(PORT,'0.0.0.0',()=>console.log('TACTICORE license server on :'+PORT+'  DATA_DIR='+DATA_DIR));
