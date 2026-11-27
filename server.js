// TACTICORE license server (production). Node built-in http only — no dependencies.
// Auto-manages its own signing keypair (private key stays on the server, never in the repo).
// Licenses persisted to a JSON file under DATA_DIR. Admin endpoints protected by ADMIN_PASS.
const http=require('http'), crypto=require('crypto'), fs=require('fs'), path=require('path'), url=require('url');

const PORT=process.env.PORT||8799;
const DATA_DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const ADMIN_PASS=process.env.ADMIN_PASS||'changeme';      // set a strong one in Render → Environment
const GRACE_DAYS=+(process.env.GRACE_DAYS||3);
try{fs.mkdirSync(DATA_DIR,{recursive:true});}catch(e){}

// ---- signing keypair (persisted; private key lives here only) ----
const KEYFILE=path.join(DATA_DIR,'server-keys.json');
let privKey,pubJwk;
(function initKeys(){
  try{
    const k=JSON.parse(fs.readFileSync(KEYFILE,'utf8'));
    privKey=crypto.createPrivateKey({key:k.priv,format:'jwk'}); pubJwk=k.pub;
  }catch(_){
    const {publicKey,privateKey}=crypto.generateKeyPairSync('ec',{namedCurve:'P-256'});
    pubJwk=publicKey.export({format:'jwk'});
    fs.writeFileSync(KEYFILE,JSON.stringify({priv:privateKey.export({format:'jwk'}),pub:pubJwk}));
    privKey=privateKey;
    console.log('generated new signing keypair');
  }
})();

// ---- license store ----
const DBFILE=path.join(DATA_DIR,'licenses.json');
let DB={};
try{DB=JSON.parse(fs.readFileSync(DBFILE,'utf8'));}catch(_){DB={};}
function save(){try{fs.writeFileSync(DBFILE,JSON.stringify(DB,null,2));}catch(e){console.error('save failed',e);}}
function genCode(){return 'TC-'+Array.from({length:4},()=>Math.random().toString(36).slice(2,6).toUpperCase()).join('-');}

const b64u=b=>Buffer.from(b).toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
function sign(obj){const p=b64u(JSON.stringify(obj));const s=crypto.createSign('SHA256').update(p).sign({key:privKey,dsaEncoding:'ieee-p1363'});return p+'.'+b64u(s);}
function body(req){return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(_){r({})}});});}
function json(res,code,obj){res.writeHead(code,{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'content-type,x-admin-pass','access-control-allow-methods':'GET,POST,OPTIONS'});res.end(JSON.stringify(obj));}
function page(res,file){try{res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(fs.readFileSync(path.join(__dirname,'public',file),'utf8'));}catch(e){json(res,404,{err:'not found'});}}

const srv=http.createServer(async(req,res)=>{
  const u=url.parse(req.url,true);
  if(req.method==='OPTIONS')return json(res,200,{});

  if(u.pathname==='/pubkey')return json(res,200,{pub:pubJwk});

  // ----- client -----
  if(u.pathname==='/activate'&&req.method==='POST'){
    const {code,hwid}=await body(req); const L=DB[code];
    if(!L)return json(res,200,{ok:false,reason:'كود غير موجود'});
    if(L.revoked)return json(res,200,{ok:false,reason:'الترخيص ملغي'});
    let dev=(L.devices||[]).find(d=>d.hwid===hwid);
    if(!dev){ L.devices=L.devices||[]; if(L.devices.length>=L.maxDevices)return json(res,200,{ok:false,reason:'تجاوزت عدد الأجهزة المسموح'}); dev={hwid,firstSeen:Date.now()}; L.devices.push(dev); save(); }
    const now=Date.now();
    const exp=L.type==='trial'?dev.firstSeen+L.days*86400000:now+GRACE_DAYS*86400000;
    return json(res,200,{ok:true,token:sign({code,hwid,name:L.name,type:L.type,exp,iat:now}),exp});
  }
  if(u.pathname==='/check'&&req.method==='POST'){
    const {code}=await body(req); const L=DB[code];
    if(!L)return json(res,200,{valid:false,reason:'كود غير موجود'});
    if(L.revoked)return json(res,200,{valid:false,revoked:true,reason:'الترخيص ملغي'});
    return json(res,200,{valid:true});
  }

  // ----- admin (protected) -----
  if(u.pathname.startsWith('/admin/')){
    if((req.headers['x-admin-pass']||'')!==ADMIN_PASS)return json(res,401,{err:'unauthorized'});
    if(u.pathname==='/admin/create'&&req.method==='POST'){
      const {name,maxDevices,days,type}=await body(req); const code=genCode();
      DB[code]={name:name||'عميل',maxDevices:+maxDevices||1,days:+days||0,type:type||'full',revoked:false,created:Date.now(),devices:[]}; save();
      return json(res,200,{ok:true,code});
    }
    if(u.pathname==='/admin/revoke'&&req.method==='POST'){const {code}=await body(req);if(DB[code]){DB[code].revoked=true;save();}return json(res,200,{ok:!!DB[code]});}
    if(u.pathname==='/admin/unrevoke'&&req.method==='POST'){const {code}=await body(req);if(DB[code]){DB[code].revoked=false;save();}return json(res,200,{ok:!!DB[code]});}
    if(u.pathname==='/admin/delete'&&req.method==='POST'){const {code}=await body(req);const had=!!DB[code];delete DB[code];save();return json(res,200,{ok:had});}
    if(u.pathname==='/admin/list')return json(res,200,{licenses:Object.entries(DB).map(([code,L])=>({code,name:L.name,type:L.type,days:L.days,maxDevices:L.maxDevices,revoked:L.revoked,devices:(L.devices||[]).length}))});
    return json(res,404,{err:'not found'});
  }

  if(u.pathname==='/program')return page(res,'program.html');
  if(u.pathname==='/'||u.pathname==='/admin')return page(res,'admin.html');
  json(res,404,{err:'not found'});
});
srv.listen(PORT,'0.0.0.0',()=>console.log('TACTICORE license server on :'+PORT+'  DATA_DIR='+DATA_DIR));
