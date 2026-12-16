// Open a local comparison page with network disabled and verify all scene pairs.
const {app,BrowserWindow} = require("electron");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
app.setPath("userData",fs.mkdtempSync(path.join(os.tmpdir(),"tf-review-ui-")));
async function verify(){
  const pick=document.querySelector("select");
  const stage=document.querySelector("figure");
  const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const errors=[];
  if(pick.options.length<20)errors.push("too few options");
  for(let i=0;i<pick.options.length;i++){
    pick.selectedIndex=i;
    pick.dispatchEvent(new Event("change"));
    const old=document.querySelector("#old"),fresh=document.querySelector("#fresh");
    await Promise.all([fresh.decode(),old.decode()]);
    if(old.naturalWidth!==fresh.naturalWidth||old.naturalHeight!==fresh.naturalHeight)errors.push("aspect "+i);
    if(stage.clientWidth<200||stage.clientHeight<100)errors.push("small "+i);
    for(const n of [100,50,0]){
      document.querySelector('[data-n="'+n+'"]').click();
      if(stage.style.getPropertyValue("--split")!==n+"%")errors.push("split "+i);
    }
  }
  document.querySelector("#next").click();
  if(pick.selectedIndex!==0)errors.push("navigation");
  const range=document.querySelector("input");range.value="27";range.dispatchEvent(new Event("input"));
  if(stage.style.getPropertyValue("--split")!=="27%")errors.push("slider");
  document.querySelector('[data-n="0"]').click();
  await wait();
  if(document.body.scrollWidth>innerWidth)errors.push("overflow");
  return {count:pick.options.length,errors};
}
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  win.webContents.session.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_,cb)=>cb({cancel:true}));
  await win.loadFile(path.resolve(process.argv[2]));
  const result=await win.webContents.executeJavaScript("("+verify.toString()+")()");
  console.log(JSON.stringify(result));
  fs.writeFileSync("artifacts/verification/review-index.png",(await win.webContents.capturePage()).toPNG());
  app.exit(result.errors.length?1:0);
}).catch(err=>{console.error(err);app.exit(1)});
