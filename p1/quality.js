/* PiAi – HOÀN THIỆN ẢNH (dùng chung cho Cải Tạo AI, Chỉnh Sửa Ảnh và mọi tác vụ ảnh có ảnh gốc).
   - Phóng ảnh về ≥ độ phân giải gốc (canvas nhiều bước, chất lượng cao) + làm nét nhẹ + JPEG 0.95.
   - Khớp màu/độ sáng, khớp hạt ảnh (grain), ghép viền mềm – dùng bởi PiAnnot khi khung hình khớp.
   - Đo độ nét vùng sửa (phát hiện mảng mờ / vết vá).
   - Chặn ảnh vô dụng: tác vụ cải tạo/chỉnh sửa KHÔNG BAO GIỜ nhận ảnh vẽ lại từ đầu (Pollinations).
   KHÔNG chứa key nào. */
window.PiQ=(()=>{
const MAXE=(navigator.deviceMemory&&navigator.deviceMemory<=4)?4096:6144,JPG=.95;
const load=u=>new Promise((r,j)=>{const i=new Image();i.crossOrigin="anonymous";i.onload=()=>r(i);i.onerror=()=>j(new Error("không đọc được ảnh"));i.src=u});
const cv=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const isEditTool=k=>{try{const t=W[k];return !!t&&!t.custom&&(t.tab=="reno"||t.grp=="reno"||t.tab=="edit"||k=="edit")}catch(_){return false}};
const NO_POST=["up4k","txt2img","poster","draw2d","analysis","pgen","mood"];
/* phóng nhiều bước ×2 (mịn hơn 1 lần) */
function resize(src,w,h){w=Math.round(w);h=Math.round(h);let cur=src,cw=src.naturalWidth||src.width,ch=src.naturalHeight||src.height;
 while(cw*2<w&&ch*2<h){const c=cv(cw*2,ch*2),x=c.getContext("2d");x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(cur,0,0,c.width,c.height);cur=c;cw=c.width;ch=c.height}
 const c=cv(w,h),x=c.getContext("2d");x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(cur,0,0,w,h);return c}
/* unsharp mask: bỏ qua chênh lệch rất nhỏ để không khuếch đại nhiễu */
function sharpen(c,amount=.5,radius=1,th=2,maskD=null){const w=c.width,h=c.height,x=c.getContext("2d");const b=cv(w,h),bx=b.getContext("2d");bx.filter=`blur(${radius}px)`;bx.drawImage(c,0,0);bx.filter="none";
 const d=x.getImageData(0,0,w,h),p=d.data,q=bx.getImageData(0,0,w,h).data;
 for(let i=0;i<p.length;i+=4){if(q[i+3]<250)continue;const k=maskD?amount*maskD[i]/255:amount;if(!k)continue;for(let ch=0;ch<3;ch++){const df=p[i+ch]-q[i+ch];if(df>th||df<-th)p[i+ch]=Math.max(0,Math.min(255,p[i+ch]+k*df))}}
 x.putImageData(d,0,0);return c}
/* năng lượng chi tiết nhỏ (|Laplacian| trung bình) trong 1 vùng chuẩn hoá 0–1 */
function detail(img,b,px=320){const W0=img.naturalWidth||img.width,H0=img.naturalHeight||img.height;const sx=b.x*W0,sy=b.y*H0,sw=Math.max(4,b.w*W0),sh=Math.max(4,b.h*H0);const k=Math.min(1,px/Math.max(sw,sh));
 const c=cv(sw*k,sh*k),x=c.getContext("2d");x.drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height);const d=x.getImageData(0,0,c.width,c.height).data,w=c.width,h=c.height;let s=0,n=0;
 const g=i=>.299*d[i]+.587*d[i+1]+.114*d[i+2];for(let y=1;y<h-1;y++)for(let X=1;X<w-1;X++){const i=(y*w+X)*4;s+=Math.abs(4*g(i)-g(i-4)-g(i+4)-g(i-4*w)-g(i+4*w));n++}return n?s/n:0}
/* độ nét vùng sửa so với ảnh gốc cùng vùng (đã quy về cùng số điểm ảnh) – <.35 là mảng mờ/vết vá rõ */
async function sharpRatio(origU,resU,boxes){try{const A=await load(origU),B=await load(resU);return boxes.map(b=>{const a=detail(A,b),r=detail(B,b);return a<3?null:r/a})}catch(_){return []}}
/* ảnh ra cuối: ≥ độ phân giải gốc (tối đa 6144), làm nét nhẹ khi phải phóng, JPEG 0.95 */
async function upTo(resU,origU,opt={}){const B=await load(resU);let tw=B.width,th=B.height,up=1;
 if(origU){try{const A=await load(origU);const k=Math.max(A.width/B.width,A.height/B.height);if(k>1.01){up=k;tw=B.width*k;th=B.height*k}}catch(_){}}
 const lim=Math.min(1,MAXE/Math.max(tw,th));tw*=lim;th*=lim;up*=lim;
 const c=up>1.01?resize(B,tw,th):(()=>{const c=cv(B.width,B.height);c.getContext("2d").drawImage(B,0,0);return c})();
 if(up>1.15&&opt.sharpen!==false)sharpen(c,Math.min(.9,.35+.2*Math.log2(up)),Math.max(1,Math.round(up*.6)));
 return {url:c.toDataURL("image/jpeg",JPG),w:c.width,h:c.height,up:+up.toFixed(2),from:[B.width,B.height]}}
/* thống kê kênh màu trong vùng m (Uint8 0/1) */
function stats(d,m){const s=[0,0,0],q=[0,0,0];let n=0;for(let i=0,j=0;i<d.length;i+=4,j++){if(!m[j])continue;n++;for(let c=0;c<3;c++){s[c]+=d[i+c];q[c]+=d[i+c]*d[i+c]}}
 if(n<50)return null;return {n,mean:s.map(v=>v/n),sd:s.map((v,c)=>Math.sqrt(Math.max(1,q[c]/n-(v/n)**2)))}}
/* độ lệch chuẩn thành phần tần số cao (hạt ảnh) */
function grain(d,w,h,m){let s=0,n=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const j=y*w+x;if(m&&!m[j])continue;const i=j*4;const g=v=>d[v]+d[v+1]+d[v+2];const hp=(g(i)-(g(i-4)+g(i+4)+g(i-4*w)+g(i+4*w))/4)/3;s+=hp*hp;n++}return n>50?Math.sqrt(s/n):null}
return {load,cv,resize,sharpen,detail,sharpRatio,upTo,stats,grain,isEditTool,NO_POST,JPG,MAXE};
})();

/* ---------- gắn vào app ---------- */
(function(){
function install(){if(typeof wrun!="function"||typeof callImage!="function"||typeof imgTask!="function"||!window.PiFree)return setTimeout(install,200);
 /* lệnh sửa cục bộ (ghi chú) không bị bọc thêm "tạo ảnh MỚI, đổi ánh sáng/bối cảnh…" */
 const _it=imgTask;imgTask=function(p,h){if(window.PI_EDIT_RAW)return p;return _it.apply(this,arguments)};
 /* tác vụ cải tạo/chỉnh sửa: chỉ nhận nguồn GIỮ ảnh gốc; ảnh ra luôn ≥ độ phân giải gốc, JPEG 0.95 */
 const _ci=callImage;callImage=async function(prompt,img,ratio,size,extra){const u=await _ci.apply(this,arguments);
  if(img&&PiQ.isEditTool(typeof wTool!="undefined"?wTool:"")&&/pollinations/i.test(String(window.LAST_FREE_M||""))&&window.PiFree&&PiFree.tier()=="free"){
   const e=new Error(NOSRC_MSG);e.nosrc=1;throw e}
  return u};
 const _w=wrun;wrun=async function(){const k=typeof wTool!="undefined"?wTool:"";const t=W[k]||{};const edit=PiQ.isEditTool(k)&&!!wsrc;
  /* ảnh có ghi chú sẵn nhưng chưa đọc được → không tạo ảnh vô dụng */
  try{const A=window.PiAnnot;if(edit&&A&&A.st.on&&A.st.pre&&A.st.src===wsrc&&!A.st.items.some(i=>(i.text||"").trim())){wmsg("⚠ Chưa đọc được ghi chú trên ảnh nên Pi KHÔNG tạo ảnh (tạo sẽ ra ảnh sai). Bấm 🔍 Đọc ghi chú trên ảnh lần nữa, tự vẽ ghi chú, hoặc chọn 🔑 Key riêng để AI đọc chắc hơn. Không trừ xu.");return}}catch(_){}
  const oldM=typeof wModel!="undefined"?wModel:"";let swapped=0;
  /* Key riêng chỉ có OpenAI → luôn dùng GPT Image (không rơi vào DEMO/Gemini thiếu key) */
  try{if(PiFree.tier()=="own"&&S.piai_okey&&!S.piai_key&&!isGptM(wModel)){wModel=GPT_IMG_M();swapped=1}}catch(_){}
  const annot=!!(window.PiAnnot&&PiAnnot.active&&PiAnnot.active());
  if(edit)window.PI_LOCKED_ONLY=1;
  try{await _w.apply(this,arguments)}finally{window.PI_LOCKED_ONLY=0;if(swapped)wModel=oldM}
  /* hậu kỳ chung cho tác vụ ảnh có ảnh gốc (ghi chú đã tự hậu kỳ riêng) */
  if(annot||!wres||wres.type!="img"||t.nosrc||!wsrc||PiQ.NO_POST.includes(k))return;
  try{const out=[];for(const u of (wAll&&wAll.length?wAll:[wres.data])){if(/^data:image|^blob:|^https?:/.test(u)){const r=await PiQ.upTo(u,wsrc);out.push(r.url);window.PI_POST_LAST=r}else out.push(u)}
   if(out.length){wAll=out;wres.data=out[0];wshow(wsrcs&&wsrcs.length>1?wsrcs[0]:wsrc,out[0]);try{if(wAll.length>1)gridR()}catch(_){}const m=$("wmsg");if(m&&window.PI_POST_LAST)m.textContent=(m.textContent?m.textContent+" · ":"")+`Hoàn thiện: ${PI_POST_LAST.w}×${PI_POST_LAST.h}px, JPEG 95%`}}catch(e){console.warn("[PiQ] hậu kỳ",e)}};
}
const NOSRC_MSG="Nguồn miễn phí giữ nguyên ảnh gốc (FLUX Kontext) đã hết lượt hôm nay – Pi KHÔNG trả ảnh vẽ lại từ đầu vì sẽ sai công trình. Chọn 🔑 Key riêng (OpenAI/Gemini) để sửa chắc tay, hoặc thử lại sau. Không trừ xu.";
window.PIQ_NOSRC_MSG=NOSRC_MSG;
install();
})();
