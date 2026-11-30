/* PiAi – GHI CHÚ TRỰC TIẾP LÊN ẢNH (tab Cải Tạo AI + Chỉnh Sửa Ảnh).
   Người dùng vẽ mũi tên / khung / vòng / bút / chữ lên ảnh gốc → mỗi ghi chú có số, toạ độ chuẩn hoá 0–1, bbox, nội dung.
   Khi tạo: gửi ảnh gốc SẠCH + ảnh đã vẽ ghi chú (nguồn nhận nhiều ảnh) + danh sách lệnh rõ ràng; nguồn 1 ảnh → ảnh sạch + lệnh có vị trí.
   Mask từ bbox: khoá vùng ngoài đánh dấu (ghép lại ảnh gốc ngoài mask) + kiểm còn sót dấu vẽ. Tự kiểm từng ghi chú bằng AI thị giác.
   KHÔNG chứa key nào. */
window.PiAnnot=(()=>{
const $=id=>document.getElementById(id);
const COLS=[["#ff2a2a","Đỏ"],["#ffd400","Vàng"],["#00c2ff","Xanh dương"],["#22d36b","Xanh lá"],["#ffffff","Trắng"]];
const TOOLS=[["arrow","➚","Mũi tên"],["rect","▭","Khung"],["ellipse","◯","Khoanh tròn"],["pen","✎","Bút vẽ"],["text","T","Ghi chú chữ"]];
const TYPE_VI={arrow:"mũi tên",rect:"khung",ellipse:"vòng khoanh",pen:"nét bút",text:"ghi chú",read:"ghi chú đọc từ ảnh"};
let st={on:false,pre:false,tool:"arrow",col:"#ff2a2a",items:[],hist:[],src:null,img:null,lock:true,check:true,tries:3,draft:null,sel:-1,ai:{}};
const clamp=v=>Math.max(0,Math.min(1,v));
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const isOn=k=>{try{const t=W[k];return !!t&&!t.custom&&(t.tab=="reno"||t.grp=="reno"||k=="edit")}catch(_){return false}};
/* ---------------- vị trí bằng lời ---------------- */
function bboxOf(pts,pad=0){let x0=1,y0=1,x1=0,y1=0;pts.forEach(([x,y])=>{x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)});x0=clamp(x0-pad);y0=clamp(y0-pad);x1=clamp(x1+pad);y1=clamp(y1+pad);return {x:x0,y:y0,w:Math.max(.005,x1-x0),h:Math.max(.005,y1-y0)}}
function where(b){const cx=b.x+b.w/2,cy=b.y+b.h/2;const h=cx<.34?0:cx>.66?2:1,v=cy<.34?0:cy>.66?2:1;
 const HV=["trái","giữa","phải"],VV=["trên","giữa","dưới"],HE=["left","center","right"],VE=["top","middle","bottom"];
 const vi=h==1&&v==1?"chính giữa ảnh":h==1?`giữa phía ${VV[v]}`:v==1?`giữa bên ${HV[h]}`:`góc ${VV[v]} ${HV[h]}`;
 const en=h==1&&v==1?"center of the image":h==1?`${VE[v]}-center`:v==1?`middle-${HE[h]}`:`${VE[v]}-${HE[h]} corner`;
 const P=x=>Math.round(x*100);
 return {vi,en,box:`x ${P(b.x)}–${P(b.x+b.w)}%, y ${P(b.y)}–${P(b.y+b.h)}%`,c:[+(cx).toFixed(3),+(cy).toFixed(3)]}}
/* vùng tác động của 1 ghi chú: mũi tên → quanh đầu mũi tên; khung/vòng → đúng khung; bút → bao nét; chữ → quanh điểm bấm */
function targetBoxes(it){if(it.type=="read")return it.boxes||[];
 if(it.type=="arrow"){const [x,y]=it.pts[it.pts.length-1];const r=.07;return [{x:clamp(x-r),y:clamp(y-r),w:Math.min(2*r,1-clamp(x-r)),h:Math.min(2*r,1-clamp(y-r))}]}
 if(it.type=="text"){const [x,y]=it.pts[0];const r=.06;return [{x:clamp(x-r),y:clamp(y-r),w:Math.min(2*r,1-clamp(x-r)),h:Math.min(2*r,1-clamp(y-r))}]}
 return [bboxOf(it.pts)]}
/* ---------------- chuẩn hoá nhãn ngắn → lệnh đầy đủ (tiếng Anh cho model ảnh) ---------------- */
const DICT=[["xe tải","truck"],["xe container","container truck"],["xe ô tô","cars"],["ô tô","cars"],["xe hơi","cars"],["xe mô tô","motorbikes"],["mô tô","motorbikes"],["xe máy","motorbikes"],["xe đạp","bicycles"],["hàng rào","fence"],["tường rào","boundary wall"],["cổng","gate"],["cây xanh","green trees"],["cây cổ thụ","large mature tree"],["cây","tree"],["bồn hoa","flower bed"],["thảm cỏ","lawn"],["cỏ","grass"],["mái ngói","clay tile roof"],["ngói","clay tiles"],["mái che","shade canopy"],["mái tôn","metal roof"],["mái hiên","canopy"],["mái","roof"],["cửa cuốn","roller shutter door"],["cửa sổ","window"],["cửa kính","glass door"],["cửa","door"],["kính","glass"],["tường","wall"],["biển hiệu","signboard"],["bảng hiệu","signboard"],["logo","logo"],["người","people"],["đèn","lights"],["ban công","balcony"],["lam gỗ","wooden louvers"],["lam","louvers"],["gỗ","wood"],["đá","stone"],["gạch","brick"],["sân","yard"],["bãi đậu xe","parking lot"],["bãi xe","parking lot"],["vỉa hè","sidewalk"],["đường","road"],["hồ bơi","swimming pool"],["hồ","pond"],["cột","column"],["cầu thang","staircase"],["bậc thang","steps"],["dây điện","power lines"],["cột điện","utility pole"],["rác","trash"],["vạch kẻ","road markings"],["sơn","paint"],["trắng","white"],["đen","black"],["xám","grey"],["vàng","yellow"],["đỏ","red"],["xanh lá","green"],["xanh dương","blue"],["xanh","green"],["nâu","brown"],["be","beige"],["dãy xe","rows"],["dãy","rows"],["hàng","rows"],["gọn","neatly"],["phía trước","in front"],["phía sau","at the back"],["bên trái","on the left"],["bên phải","on the right"],["trên","on the"],["dưới","under the"],["ở","at"],["của","of"],["và","and"],["cho","for"],["khu","area"],["màu",""],["các",""],["này",""],["đó",""],["kia",""],["ấy",""],["những",""],["cái",""],["chiếc",""]];
const DICTS=DICT.slice().sort((a,b)=>b[0].length-a[0].length);
function enObj(s){s=" "+String(s).toLowerCase().normalize("NFC").replace(/[.,;:!?]/g," ")+" ";for(const [v,e] of DICTS)s=s.split(" "+v+" ").join(" "+e+" ").split(" "+v+" ").join(" "+e+" ");return s.replace(/\s+/g," ").trim()}
function rule(label){const r=rule0(label);const L=String(label||"").trim();if(r.ok&&/[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(r.en))return {ok:false,en:r.en.replace(/\.$/,"")+` (architect's Vietnamese note: "${L}").`};return r}
const KEEP_RX=/(giữ nguyên|để nguyên|giữ lại|không đổi|không sửa|không thay)/;
const isKeep=t=>KEEP_RX.test(String(t||"").toLowerCase());
function rule0(label){const L=String(label||"").trim(),l=L.toLowerCase();if(!L)return {en:"",ok:false};let m;
 if(KEEP_RX.test(l)){const obj=l.replace(KEEP_RX,"").trim();const fence=/hàng rào|tường rào|\brào\b/.test(obj),open=/(hở|thoáng|song|xuyên|lưới)/.test(obj);return {ok:true,keep:true,en:`KEEP the ${fence?(open?"existing open see-through fence":"existing fence"):enObj(obj)||"element"} at this spot EXACTLY as it is – do not change, move or restyle it (it is a reference, not an edit).`}}
 if(/hàng rào|tường rào|\brào\b/.test(l)&&/(hở|thoáng|song|xuyên|nhìn qua|lưới)/.test(l))return {ok:true,en:"Replace the fence at this spot with an OPEN see-through fence: slim vertical metal bars/railings with clear gaps so you can see through it; keep the same height and the same fence line."};
 if(/hàng rào|tường rào|\brào\b/.test(l)&&/(kín|đặc|xây|đặc kín|che)/.test(l))return {ok:true,en:"Replace the fence at this spot with a SOLID opaque fence wall (plastered masonry, no gaps, cannot see through); keep the same height and the same fence line."};
 if((m=l.match(/^(bỏ|xoá|xóa|loại bỏ|dẹp|bớt|gỡ|không có)\s+(.+)/)))return {ok:true,en:`REMOVE the ${enObj(m[2])} at this spot completely and fill the area with what naturally belongs there (matching ground, grass, pavement or background), seamless and realistic.`};
 if((m=l.match(/(xếp|sắp xếp|bố trí|sắp)\s+(.+?)\s*(gọn|thẳng|ngay ngắn|lại)?\s*(thành|theo)?\s*(\d+)\s*(dãy|hàng)/))){const n=m[5];return {ok:true,en:`Rearrange the ${enObj(m[2].replace(/\b(gọn|thẳng|ngay ngắn|lại|thành)\b/g,""))} at this spot neatly into exactly ${n} straight parallel rows, evenly spaced and tidy, same kind and roughly the same number of vehicles/objects.`}}
 if((m=l.match(/(xếp|sắp xếp|dọn|bố trí)\s+(.+?)\s*(gọn|thẳng|ngay ngắn)/)))return {ok:true,en:`Rearrange the ${enObj(m[2])} at this spot into neat, straight, evenly spaced rows; tidy and orderly.`};
 if((m=l.match(/^(đổi|thay|chuyển|biến)\s+(.+?)\s+(thành|sang|bằng)\s+(.+)/)))return {ok:true,en:`Change the ${enObj(m[2])} at this spot into ${enObj(m[4])}; keep its position, size and perspective.`};
 if((m=l.match(/^(thêm|bổ sung|trồng|đặt|làm)\s+(.+)/)))return {ok:true,en:`ADD ${enObj(m[2])} at this spot, realistic scale and perspective, naturally integrated with the scene.`};
 if((m=l.match(/^(sơn lại|sơn|đổi màu)\s+(.+?)\s+(sang màu|thành màu|màu)\s+(.+)$/)))return {ok:true,en:`Repaint the ${enObj(m[2])} at this spot in ${enObj(m[4])}; keep its shape, size and texture.`};
 if((m=l.match(/^(sơn lại|sơn|đổi màu)\s+(.+)/)))return {ok:true,en:`Repaint the element at this spot ${enObj(m[2])}; keep its shape and texture.`};
 if((m=l.match(/^(nâng|hạ|nới|mở rộng|thu hẹp|kéo dài|cắt ngắn)\s+(.+)/)))return {ok:true,en:`At this spot: ${m[1]=="nâng"?"raise":m[1]=="hạ"?"lower":m[1]=="mở rộng"||m[1]=="nới"?"widen":m[1]=="thu hẹp"?"narrow":m[1]=="kéo dài"?"extend":"shorten"} the ${enObj(m[2])}.`};
 return {ok:false,en:`At this spot apply exactly this change requested by the architect (Vietnamese): "${L}" (≈ ${enObj(L)}).`}}
function cmdOf(it){const k=(it.text||"").trim();return (st.ai[k]||rule(k).en||"")}
/* nhóm ghi chú cùng nội dung → 1 lệnh nhiều vị trí */
function instructions(){const g=[];st.items.forEach((it,i)=>{const k=(it.text||"").trim();if(!k)return;let e=g.find(x=>x.text.toLowerCase()==k.toLowerCase());if(!e){e={n:g.length+1,text:k,cmd:cmdOf(it),keep:isKeep(k),marks:[],boxes:[]};g.push(e)}e.marks.push(i+1);e.boxes.push(...targetBoxes(it))});
 g.forEach(e=>e.where=e.boxes.map(where));return g}
function structured(){return st.items.map((it,i)=>{const b=targetBoxes(it);return {n:i+1,type:it.type,text:it.text||"",points:it.pts?it.pts.map(p=>p.map(v=>+v.toFixed(4))):[],bbox:b.map(x=>({x:+x.x.toFixed(4),y:+x.y.toFixed(4),w:+x.w.toFixed(4),h:+x.h.toFixed(4)})),where:b.map(x=>where(x).vi)}})}
/* ---------------- prompt ---------------- */
function buildPrompt(mode,extra){const G=instructions();const pre=st.pre;
 const lines=G.map(e=>`${e.n}. [${e.where.map(w=>w.en+" ("+w.box+")").join("; ")}] ${e.cmd}${/^At this spot apply/.test(e.cmd)?"":` (architect's note: "${e.text}")`}`);
 const marksTxt=pre&&st.marks&&st.marks.length?"\nThe user's marks to erase are around: "+st.marks.map(b=>where(b).en+" ("+where(b).box+")").join("; ")+".":"";
 const user=(extra||"").trim();
 if(mode=="multi")return [
  "PRECISE LOCAL EDIT from the architect's numbered annotations.",
  pre?"IMAGE 1 = the photo to edit; it CONTAINS the architect's hand-drawn arrows, outlines and text labels. IMAGE 2 (if present) is a copy for locating them.":"IMAGE 1 = the CLEAN original photo to edit (this is the base: keep its framing, camera, perspective and size).",
  pre?"":"IMAGE 2 = the SAME photo with the architect's numbered hand-drawn marks (arrows, boxes, circles, labels) that show WHERE each change goes. Use IMAGE 2 ONLY to locate the spots – NEVER copy any of its marks.",
  "Apply EXACTLY these changes (positions: x 0% = left edge, 100% = right edge; y 0% = top, 100% = bottom):",...lines,
  user?"Overall note from the architect (apply only if it does not contradict the list): "+user:"",
  "RULES:",
  "- Change ONLY the marked spots. Everything that is not marked stays exactly as in IMAGE 1: buildings, camera angle, perspective, lighting, colours, vehicles, trees, sky, people.",
  pre?"- ERASE every arrow, line, circle, box, number, label box and text the architect drew, and restore what is behind them naturally."+marksTxt:"",
  "- The final image must be a clean photorealistic photo with ABSOLUTELY NO arrows, lines, outlines, circles, boxes, numbers, labels, captions, text or annotation marks of any kind.",
  "- Same aspect ratio, same framing and same resolution feel as IMAGE 1.",
  ...FINISH].filter(Boolean).join("\n");
 /* 1 ảnh (FLUX Kontext …): ngắn gọn, tiếng Anh */
 return ["Edit this photo. Make ONLY these changes:",...G.map(e=>`${e.n}) at the ${e.where.map(w=>w.en+" ("+w.box+")").join(" and ")}: ${e.cmd.replace(/ \(≈[^)]*\)/,"")}`),
  pre?"Also erase all red hand-drawn arrows, outlines and text labels completely and restore the background behind them."+marksTxt:"",
  user?"Note: "+user:"",
  "Keep everything else exactly the same (camera, buildings, lighting, colours). No text, arrows, numbers or marks in the result.",
  FINISH1].filter(Boolean).join("\n")}
/* yêu cầu HOÀN THIỆN cho mọi lệnh sửa: ảnh ra phải chỉn chu như ảnh chụp thật */
const FINISH=["FINISH QUALITY (the result must be a finished, client-ready photo):",
 "- Photorealistic architectural photograph, at least as sharp and detailed as IMAGE 1: crisp edges, fine texture, real materials (concrete, plaster, metal, glass, asphalt, grass, foliage); no smudges, no painterly or plastic CGI look.",
 "- Every new or changed element matches IMAGE 1's lighting direction, shadow softness, white balance, exposure, colour grading, grain and perspective/vanishing lines, with correct scale and cast shadows.",
 "- Seamless blend: no visible patch, seam, halo, blurred or smeared blotch, cloned/repeated texture or flat colour block where something was removed or replaced.",
 "- No distorted or melted objects: vehicles, people, fences, railings, poles and lines stay straight, complete and physically correct.",
 "- No garbage text, fake letters, watermark or logo anywhere; no extra objects that were not requested."];
const FINISH1="Photorealistic finished photo: sharp real materials, same lighting, colours, grain and perspective as the photo, seamless blend with no patch or blur, no distorted cars/people/fences, no text.";
/* ---------------- vẽ ---------------- */
function W_(){const c=$("pa-c");return c?c.width:1000}
function lw(){return Math.max(3,Math.round(W_()*.0045))}
function drawArrow(x,a,b,col,w){const [x1,y1]=a,[x2,y2]=b;const ang=Math.atan2(y2-y1,x2-x1),h=w*4.5;x.strokeStyle=col;x.lineWidth=w;x.beginPath();x.moveTo(x1,y1);x.lineTo(x2-Math.cos(ang)*h*.6,y2-Math.sin(ang)*h*.6);x.stroke();x.fillStyle=col;x.beginPath();x.moveTo(x2,y2);x.lineTo(x2-h*Math.cos(ang-.42),y2-h*Math.sin(ang-.42));x.lineTo(x2-h*Math.cos(ang+.42),y2-h*Math.sin(ang+.42));x.closePath();x.fill()}
function label(x,txt,px,py,col,fs,r=0){x.font=`700 ${fs}px system-ui,"Segoe UI",Roboto,sans-serif`;const tw=x.measureText(txt).width,pad=fs*.35,W=x.canvas.width,H=x.canvas.height;if(px+tw+2*pad>W-2&&px-tw-2*pad-2.6*r>2)px=px-tw-2*pad-2.6*r;let lx=Math.min(Math.max(2,px),W-tw-2*pad-2),ly=Math.min(Math.max(2,py),H-fs-2*pad-2);x.fillStyle="rgba(255,248,196,.93)";x.fillRect(lx,ly,tw+2*pad,fs+2*pad);x.strokeStyle=col;x.lineWidth=Math.max(1,fs*.06);x.strokeRect(lx,ly,tw+2*pad,fs+2*pad);x.fillStyle=col=="#ffffff"||col=="#ffd400"?"#c00":col;x.textBaseline="top";x.fillText(txt,lx+pad,ly+pad)}
function badge(x,n,px,py,col,r){x.fillStyle=col;x.beginPath();x.arc(px,py,r,0,7);x.fill();x.strokeStyle="#fff";x.lineWidth=Math.max(1.5,r*.15);x.stroke();x.fillStyle=col=="#ffffff"||col=="#ffd400"?"#111":"#fff";x.font=`800 ${Math.round(r*1.15)}px system-ui,sans-serif`;x.textAlign="center";x.textBaseline="middle";x.fillText(String(n),px,py+r*.05);x.textAlign="left"}
function paintItem(x,it,n,opt={}){const c=x.canvas,Wd=c.width,Hd=c.height,P=p=>[p[0]*Wd,p[1]*Hd],k=Math.min(3,c.clientWidth?Wd/c.clientWidth:(st.dispW?Wd/st.dispW:1)),w=Math.max(lw(),Math.round(2.5*k)),col=it.col||"#ff2a2a",fs=Math.max(14,Math.round(Wd*.021),Math.round(12*k)),r=Math.max(10,Math.round(Wd*.014),Math.round(9*k));
 x.save();x.lineCap=x.lineJoin="round";if(opt.sel){x.shadowColor="#fff";x.shadowBlur=w*3}
 let anchor,lab;
 if(it.type=="arrow"){const a=P(it.pts[0]),b=P(it.pts[it.pts.length-1]);drawArrow(x,a,b,col,w);anchor=a;lab=[a[0]+r*1.2,a[1]-fs*.9]}
 else if(it.type=="rect"){const [a,b]=[P(it.pts[0]),P(it.pts[1])];x.strokeStyle=col;x.lineWidth=w;x.strokeRect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));anchor=[Math.min(a[0],b[0]),Math.min(a[1],b[1])];lab=[anchor[0]+r*1.3,anchor[1]-fs*1.8]}
 else if(it.type=="ellipse"){const [a,b]=[P(it.pts[0]),P(it.pts[1])];x.strokeStyle=col;x.lineWidth=w;x.beginPath();x.ellipse((a[0]+b[0])/2,(a[1]+b[1])/2,Math.abs(b[0]-a[0])/2||1,Math.abs(b[1]-a[1])/2||1,0,0,7);x.stroke();anchor=[Math.min(a[0],b[0])+Math.abs(b[0]-a[0])*.15,Math.min(a[1],b[1])+Math.abs(b[1]-a[1])*.15];lab=[anchor[0]+r*1.3,Math.min(a[1],b[1])-fs*1.8]}
 else if(it.type=="pen"){x.strokeStyle=col;x.lineWidth=w;x.beginPath();it.pts.forEach((p,i)=>{const q=P(p);i?x.lineTo(...q):x.moveTo(...q)});x.stroke();anchor=P(it.pts[0]);lab=[anchor[0]+r*1.3,anchor[1]-fs*1.8]}
 else if(it.type=="text"){anchor=P(it.pts[0]);x.fillStyle=col;x.beginPath();x.arc(anchor[0],anchor[1],w*1.2,0,7);x.fill();lab=[anchor[0]+r*1.3,anchor[1]-fs*.7]}
 else if(it.type=="read"){x.setLineDash([w*2,w*1.5]);x.strokeStyle="#00e5ff";x.lineWidth=w*.8;(it.boxes||[]).forEach(b=>x.strokeRect(b.x*Wd,b.y*Hd,b.w*Wd,b.h*Hd));x.setLineDash([]);const b0=(it.boxes||[])[0]||{x:.5,y:.5};anchor=[b0.x*Wd,b0.y*Hd];lab=null}
 x.shadowBlur=0;if(lab&&it.text&&!opt.noText)label(x,it.text,lab[0],lab[1],col,fs,r);
 if(!opt.noNum&&anchor)badge(x,n,anchor[0],anchor[1],it.type=="read"?"#00a3c4":col,r);x.restore()}
function redraw(){const c=$("pa-c");if(!c||!c.width)return;if(c.clientWidth)st.dispW=c.clientWidth;const x=c.getContext("2d");x.clearRect(0,0,c.width,c.height);st.items.forEach((it,i)=>paintItem(x,it,i+1,{sel:i==st.sel}));if(st.draft)paintItem(x,st.draft,st.items.length+1)}
/* ảnh đã vẽ ghi chú (ảnh tham chiếu) + lớp phủ riêng (để kiểm còn sót dấu) */
async function loadI(u){return await new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>j(new Error("không đọc được ảnh"));i.src=u})}
async function annotated(max=1600){const i=await loadI(st.src);const k=Math.min(1,max/Math.max(i.width,i.height));const c=document.createElement("canvas");c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);const x=c.getContext("2d");x.drawImage(i,0,0,c.width,c.height);
 const o=document.createElement("canvas");o.width=c.width;o.height=c.height;const ox=o.getContext("2d");st.items.forEach((it,n)=>paintItem(ox,it,n+1));x.drawImage(o,0,0);return {url:c.toDataURL("image/jpeg",.92),overlay:o}}
/* mask (trắng = vùng được sửa) từ bbox, mở rộng + làm mềm */
function maskCanvas(w,h,boxes,grow=.035,feather=.02){const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,w,h);x.filter=`blur(${Math.round(Math.max(w,h)*feather)}px)`;x.fillStyle="#fff";
 boxes.forEach(b=>{const g=grow;x.fillRect((b.x-g)*w,(b.y-g)*h,(b.w+2*g)*w,(b.h+2*g)*h)});x.filter="none";return c}
function allBoxes(){const B=[];st.items.forEach(it=>{if(!isKeep(it.text))B.push(...targetBoxes(it))});if(st.pre&&st.marks)B.push(...st.marks);
 /* nét vẽ tay (khung/vòng/bút) cũng thuộc vùng được sửa */
 st.items.forEach(it=>{if(it.type=="rect"||it.type=="ellipse"||it.type=="pen")B.push(bboxOf(it.pts,.01))});return B}
function maskURL(w=1024,h=768){return maskCanvas(w,h,allBoxes(),.035,0).toDataURL("image/png")}
/* khoá vùng ngoài đánh dấu: chỉ áp khi ảnh AI khớp khung ảnh gốc.
   Mask = bbox ghi chú (nới 3.5%) ∪ vùng AI thực sự đổi nằm gần ghi chú (≤18%) → vật bị xoá/đổi lớn hơn bbox không để lại “bóng ma”. */
async function lockOutside(resultU){const A=await loadI(st.src),B=await loadI(resultU);const ra=A.width/A.height,rb=B.width/B.height;if(Math.abs(ra-rb)/ra>.03)return {url:resultU,note:"khác tỉ lệ khung – không khoá vùng"};
 const w=B.width,h=B.height,boxes=allBoxes();const s=256,sh=Math.max(8,Math.round(s*h/w));
 const px=(im)=>{const c=document.createElement("canvas");c.width=s;c.height=sh;c.getContext("2d").drawImage(im,0,0,s,sh);return c.getContext("2d").getImageData(0,0,s,sh).data};
 const da=px(A),db=px(B),base=px(maskCanvas(s,sh,boxes,.035,0)),zone=px(maskCanvas(s,sh,boxes,.18,0));
 let sum=0,n=0;for(let i=0;i<da.length;i+=4){if(zone[i]>20)continue;sum+=Math.abs((da[i]+da[i+1]+da[i+2])-(db[i]+db[i+1]+db[i+2]))/3;n++}
 const diff=n?sum/n:0;if(diff>34)return {url:resultU,note:`ảnh AI lệch khung (${diff.toFixed(0)}) – không khoá vùng`,diff};
 const m=document.createElement("canvas");m.width=s;m.height=sh;const mx=m.getContext("2d");const md=mx.createImageData(s,sh);
 for(let i=0;i<da.length;i+=4){const d=(Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2]))/3;const v=base[i]>127||(zone[i]>127&&d>38)?255:0;md.data[i]=md.data[i+1]=md.data[i+2]=v;md.data[i+3]=255}mx.putImageData(md,0,0);
 const big=document.createElement("canvas");big.width=w;big.height=h;const gx=big.getContext("2d");gx.filter=`blur(${Math.round(Math.max(w,h)*.012)}px)`;gx.drawImage(m,0,0,w,h);gx.filter="none";
 const mk=gx.getImageData(0,0,w,h).data;
 const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.drawImage(A,0,0,w,h);
 const bd=document.createElement("canvas");bd.width=w;bd.height=h;const bx=bd.getContext("2d");bx.drawImage(B,0,0,w,h);const bi=bx.getImageData(0,0,w,h);for(let i=0;i<bi.data.length;i+=4)bi.data[i+3]=Math.min(255,mk[i]*1.6);bx.putImageData(bi,0,0);x.drawImage(bd,0,0);
 return {url:c.toDataURL("image/jpeg",.93),note:"đã khoá vùng ngoài đánh dấu",diff}}
/* HẬU KỲ HOÀN THIỆN (khi khung hình khớp): ghép phần AI sửa vào ẢNH GỐC ĐỘ PHÂN GIẢI ĐẦY ĐỦ bằng mask viền mềm,
   khớp màu/độ sáng theo vành quanh vùng sửa, phóng + làm nét phần sửa, khớp hạt ảnh → không lộ mối nối.
   Khung lệch → không ghép, chỉ phóng ảnh về ≥ độ phân giải gốc + làm nét. Luôn xuất JPEG 0.95. */
async function finish(resultU){const Q=window.PiQ;const A=await loadI(st.src),B=await loadI(resultU);const ra=A.width/A.height,rb=B.width/B.height;
 const plain=async why=>{const r=await Q.upTo(resultU,st.src);return {url:r.url,note:why+` · ảnh ${r.from.join("×")}→${r.w}×${r.h}px`,framed:false,w:r.w,h:r.h,up:r.up}};
 if(Math.abs(ra-rb)/ra>.03)return plain("khác tỉ lệ khung – không ghép mask");
 const boxes=allBoxes();const s=256,sh=Math.max(8,Math.round(s*B.height/B.width));
 const px=im=>{const c=document.createElement("canvas");c.width=s;c.height=sh;c.getContext("2d").drawImage(im,0,0,s,sh);return c.getContext("2d").getImageData(0,0,s,sh).data};
 const da=px(A),db=px(B),base=px(maskCanvas(s,sh,boxes,.035,0)),zone=px(maskCanvas(s,sh,boxes,.18,0)),ring=px(maskCanvas(s,sh,boxes,.12,0));
 let sum=0,n=0;for(let i=0;i<da.length;i+=4){if(zone[i]>20)continue;sum+=Math.abs((da[i]+da[i+1]+da[i+2])-(db[i]+db[i+1]+db[i+2]))/3;n++}
 const diff=n?sum/n:0;if(diff>34)return Object.assign(await plain(`ảnh AI lệch khung (${diff.toFixed(0)})`),{diff});
 const N=s*sh,m=new Uint8Array(N),rg=new Uint8Array(N);
 /* ảnh có ghi chú sẵn: điểm ảnh màu nét vẽ (đỏ) / nền nhãn (kem) mà AI đã xoá → luôn lấy từ ảnh AI, kể cả khi AI đọc lệch vị trí nhãn */
 let mk0=null;if(st.pre){mk0=new Uint8Array(N);for(let i=0,j=0;i<da.length;i+=4,j++){const r=da[i],g=da[i+1],b=da[i+2];if((r>150&&r-g>70&&r-b>70)||(r>225&&g>210&&b>140&&b<220&&r-b>25))mk0[j]=1}
  const dl=new Uint8Array(N);for(let y=0;y<sh;y++)for(let x=0;x<s;x++){if(!mk0[y*s+x])continue;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<s&&Y<sh)dl[Y*s+X]=1}}mk0=dl}
 for(let i=0,j=0;i<da.length;i+=4,j++){const d=(Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2]))/3;m[j]=base[i]>127||(zone[i]>127&&d>38)||(mk0&&mk0[j]&&d>20)?1:0;rg[j]=!m[j]&&!(mk0&&mk0[j])&&ring[i]>127&&d<=38?1:0}
 /* khớp màu: gain/offset từng kênh để vành quanh vùng sửa của ảnh AI trùng ảnh gốc */
 const SA=Q.stats(da,rg),SB=Q.stats(db,rg);let col=null;
 if(SA&&SB){col=[0,1,2].map(c=>{const g=Math.max(.85,Math.min(1.18,SA.sd[c]/SB.sd[c]));const o=Math.max(-28,Math.min(28,SA.mean[c]-g*SB.mean[c]));return [+g.toFixed(3),+o.toFixed(1)]})}
 /* kích thước ra: ≥ ảnh gốc (và ≥ ảnh AI), tối đa PiQ.MAXE */
 let k=Math.max(1,B.width/A.width);let TW=A.width*k,TH=A.height*k;const lim=Math.min(1,Q.MAXE/Math.max(TW,TH));TW=Math.round(TW*lim);TH=Math.round(TH*lim);
 const out=Q.resize(A,TW,TH),ox=out.getContext("2d");const bc=Q.resize(B,TW,TH),bx=bc.getContext("2d");const up=TW/B.width;
 /* mask lớn viền mềm */
 const ms=document.createElement("canvas");ms.width=s;ms.height=sh;const msx=ms.getContext("2d"),mi=msx.createImageData(s,sh);for(let j=0;j<N;j++){const v=m[j]?255:0;mi.data[j*4]=mi.data[j*4+1]=mi.data[j*4+2]=v;mi.data[j*4+3]=255}msx.putImageData(mi,0,0);
 const mb=document.createElement("canvas");mb.width=TW;mb.height=TH;const mbx=mb.getContext("2d");mbx.fillStyle="#000";mbx.fillRect(0,0,TW,TH);const fe=Math.max(2,Math.round(Math.max(TW,TH)*.012));mbx.filter=`blur(${fe}px)`;mbx.drawImage(ms,0,0,TW,TH);mbx.filter="none";
 const mk=mbx.getImageData(0,0,TW,TH).data;
 /* vành lớn để đo hạt ảnh gốc */
 const rs=document.createElement("canvas");rs.width=s;rs.height=sh;const rsx=rs.getContext("2d"),ri=rsx.createImageData(s,sh);for(let j=0;j<N;j++){const v=rg[j]?255:0;ri.data[j*4]=ri.data[j*4+1]=ri.data[j*4+2]=v;ri.data[j*4+3]=255}rsx.putImageData(ri,0,0);
 const rb_=document.createElement("canvas");rb_.width=TW;rb_.height=TH;const rbx=rb_.getContext("2d");rbx.imageSmoothingEnabled=false;rbx.drawImage(rs,0,0,TW,TH);const rkd=rbx.getImageData(0,0,TW,TH).data;
 const NB=TW*TH,mIn=new Uint8Array(NB),rIn=new Uint8Array(NB);for(let j=0;j<NB;j++){mIn[j]=mk[j*4]>200?1:0;rIn[j]=rkd[j*4]>127?1:0}
 /* làm nét phần AI khi phải phóng */
 if(up>1.15)Q.sharpen(bc,Math.min(.9,.35+.2*Math.log2(up)),Math.max(1,Math.round(up*.6)),2,mk);
 const od=ox.getImageData(0,0,TW,TH),bd=bx.getImageData(0,0,TW,TH),o=od.data,b=bd.data;
 if(col)for(let i=0;i<b.length;i+=4){if(!mk[i])continue;for(let c=0;c<3;c++)b[i+c]=Math.max(0,Math.min(255,col[c][0]*b[i+c]+col[c][1]))}
 /* khớp hạt ảnh: thêm nhiễu độ sáng cho phần AI nếu mịn hơn ảnh gốc */
 const gA=Q.grain(o,TW,TH,rIn),gB=Q.grain(b,TW,TH,mIn);let addN=0;
 if(gA!=null&&gB!=null&&gA>gB){addN=Math.min(8,Math.sqrt(gA*gA-gB*gB));if(addN>.6)for(let i=0;i<b.length;i+=4){if(!mk[i])continue;const r=(Math.random()+Math.random()+Math.random()-1.5)*addN*1.41;for(let c=0;c<3;c++)b[i+c]=Math.max(0,Math.min(255,b[i+c]+r))}}
 for(let i=0;i<o.length;i+=4){const a=Math.min(1,mk[i]*1.6/255);if(!a)continue;for(let c=0;c<3;c++)o[i+c]=o[i+c]*(1-a)+b[i+c]*a}
 ox.putImageData(od,0,0);
 return {url:out.toDataURL("image/jpeg",Q.JPG),framed:true,diff,w:TW,h:TH,up:+up.toFixed(2),col,grain:{orig:gA&&+gA.toFixed(2),ai:gB&&+gB.toFixed(2),added:+addN.toFixed(2)},feather:fe,
  note:`ghép vào ảnh gốc ${TW}×${TH}px bằng mask viền mềm ${fe}px`+(col?", khớp màu":"")+(addN>.6?", khớp hạt ảnh":"")+(up>1.15?`, phóng ×${up.toFixed(2)} + làm nét`:"")}}
/* mask cho OpenAI edits: PNG cùng kích thước ảnh gửi, vùng TRONG SUỐT = được sửa */
async function oaiMask(cleanU){const i=await loadI(cleanU);const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,c.width,c.height);x.globalCompositeOperation="destination-out";const g=.035;
 allBoxes().forEach(b=>x.fillRect((b.x-g)*c.width,(b.y-g)*c.height,(b.w+2*g)*c.width,(b.h+2*g)*c.height));return c.toDataURL("image/png")}
/* kiểm còn sót dấu vẽ: so điểm ảnh kết quả với màu nét vẽ tại đúng vị trí nét */
async function leftover(resultU,overlay){try{const B=await loadI(resultU),A=await loadI(st.src);const ra=A.width/A.height,rb=B.width/B.height;if(Math.abs(ra-rb)/ra>.03)return null;
 const s=320,h=Math.round(s/ra);const g=im=>{const c=document.createElement("canvas");c.width=s;c.height=h;c.getContext("2d").drawImage(im,0,0,s,h);return c.getContext("2d").getImageData(0,0,s,h).data};
 const da=g(A),db=g(B),dov=g(overlay);let n=0,hit=0;for(let i=0;i<dov.length;i+=4){if(dov[i+3]<200)continue;const r=dov[i],gg=dov[i+1],b=dov[i+2];if(r>235&&gg>235&&b>180)continue;/* bỏ nền nhãn sáng */
  const dB=Math.abs(db[i]-r)+Math.abs(db[i+1]-gg)+Math.abs(db[i+2]-b),dA=Math.abs(da[i]-r)+Math.abs(da[i+1]-gg)+Math.abs(da[i+2]-b);if(dA<90)continue;n++;if(dB<90)hit++}
 return n>30?hit/n:null}catch(_){return null}}
async function redLeft(resultU,inputU,boxes){try{const s=320;const A=await loadI(inputU),B=await loadI(resultU);const h=Math.round(s*A.height/A.width);const g=im=>{const c=document.createElement("canvas");c.width=s;c.height=h;c.getContext("2d").drawImage(im,0,0,s,h);return c.getContext("2d").getImageData(0,0,s,h).data};const da=g(A),db=g(B);
 const red=(d,i)=>d[i]>150&&d[i]-d[i+1]>80&&d[i]-d[i+2]>80;let a=0,b=0;for(const bx of boxes){for(let y=Math.floor(bx.y*h);y<Math.min(h,(bx.y+bx.h)*h);y++)for(let x=Math.floor(bx.x*s);x<Math.min(s,(bx.x+bx.w)*s);x++){const i=(y*s+x)*4;if(red(da,i)){a++;if(red(db,i))b++}}}return a>30?b/a:null}catch(_){return null}}
/* ---------------- AI: đọc ghi chú có sẵn / chuẩn hoá nhãn / tự kiểm ---------------- */
function J(s){s=String(s||"");const a=s.indexOf("{"),b=s.lastIndexOf("}");if(a<0||b<a)throw new Error("AI không trả JSON");return JSON.parse(s.slice(a,b+1))}
const tmo=(p,ms,m)=>Promise.race([p,new Promise((_,j)=>setTimeout(()=>j(new Error(m||"quá thời gian")),ms))]);
const B1000=b=>{if(!b)return null;let {x,y,w,h}=b;if([x,y,w,h].some(v=>v>1.5)){x/=1000;y/=1000;w/=1000;h/=1000}return {x:clamp(x),y:clamp(y),w:Math.max(.01,Math.min(1-clamp(x),w)),h:Math.max(.01,Math.min(1-clamp(y),h))}};
async function readMarks(){if(!st.src)throw new Error("Chưa có ảnh");
 const sys="You read hand-drawn annotations (arrows, circles, boxes and handwritten/typed labels, usually red, often on a pale yellow label box) that an architect drew on a photo or render. Reply with JSON only.";
 const ask=`List every instruction the architect wrote on this image. For each distinct label text: copy the text EXACTLY as written (Vietnamese with diacritics), and give the area(s) its arrow(s) point to (the object to change, not the label itself). One label may have several arrows → several targets. Also give the bounding box of each drawn mark (label box and arrow) so they can be erased.
Coordinates: integers 0–1000 relative to the image (x from left, y from top). Format:
{"items":[{"label":"bỏ xe tải","targets":[{"x":40,"y":300,"w":120,"h":90}],"what":"short English description of the object at the target"}],"marks":[{"x":..,"y":..,"w":..,"h":..}]}`;
 const img=await shrink(st.src,1280);const r=await tmo(callTextM(sys,ask,[img]),120000,"Hết thời gian chờ AI đọc ghi chú");const j=J(r);
 const items=(j.items||[]).filter(x=>x&&x.label).map(x=>({type:"read",text:String(x.label).trim(),what:x.what||"",boxes:(x.targets||[]).map(B1000).filter(Boolean),col:"#00e5ff"}));
 items.forEach(it=>{if(!it.boxes.length)it.boxes=[{x:.45,y:.45,w:.1,h:.1}]});st.marks=(j.marks||[]).map(B1000).filter(Boolean);return items}
async function aiNormalize(){const G=instructions().filter(e=>!rule(e.text).ok&&!st.ai[e.text]);if(!G.length)return;
 try{const sys="You convert an architect's short Vietnamese annotation labels on a photo into precise English image-editing commands. Reply with JSON only.";
  const ask=`Photo context: ${st.ctx||"architectural photo/render"}.\nLabels (each refers to the marked spot):\n${G.map(e=>`${e.n}. "${e.text}" at ${e.where.map(w=>w.en).join(", ")}`).join("\n")}\nFor each, write ONE explicit command (imperative, English, ≤ 35 words) that says exactly what to change at that spot and that everything else stays unchanged. Example: "hàng rào hở" → "Replace the fence at this spot with an open see-through fence of slim vertical metal bars, same height and line." Format: {"items":[{"n":1,"cmd":"..."}]}`;
  const j=J(await tmo(callText(sys,ask,null),25000,"chuẩn hoá chậm"));(j.items||[]).forEach(x=>{const e=G.find(g=>g.n==x.n);if(e&&x.cmd&&x.cmd.length>8)st.ai[e.text]=String(x.cmd).trim()})}catch(e){console.warn("[PiAnnot] AI chuẩn hoá → dùng luật",e.message)}}
/* tấm so sánh cho AI chấm: hàng trên GỐC | KẾT QUẢ; mỗi ghi chú 1 hàng TRƯỚC | SAU cắt đúng vùng */
async function sheet(resultU,G){const A=await loadI(st.src),B=await loadI(resultU);const Wd=1024,pad=8,lab=26;const cw=(Wd-3*pad)/2;
 const topH=Math.round(cw*A.height/A.width);const rows=G.map(e=>{const u=e.boxes.reduce((q,b)=>({x0:Math.min(q.x0,b.x),y0:Math.min(q.y0,b.y),x1:Math.max(q.x1,b.x+b.w),y1:Math.max(q.y1,b.y+b.h)}),{x0:1,y0:1,x1:0,y1:0});
  let gw=Math.max(.22,(u.x1-u.x0)*1.6),gh=Math.max(.22,(u.y1-u.y0)*1.6);const cx=(u.x0+u.x1)/2,cy=(u.y0+u.y1)/2;let x0=clamp(cx-gw/2),y0=clamp(cy-gh/2);gw=Math.min(gw,1-x0);gh=Math.min(gh,1-y0);return {e,x0,y0,gw,gh,h:Math.min(360,Math.round(cw*(gh*A.height)/(gw*A.width)))}});
 const H=lab+topH+pad+rows.reduce((a,r)=>a+lab+r.h+pad,0);const c=document.createElement("canvas");c.width=Wd;c.height=H;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,Wd,H);
 const T=(t,X,Y)=>{x.fillStyle="#000";x.font="bold 18px sans-serif";x.textBaseline="top";x.fillText(t,X,Y+4)};
 let y=0;T("ORIGINAL (before)",pad,y);T("EDITED RESULT (after)",2*pad+cw,y);y+=lab;x.drawImage(A,pad,y,cw,topH);x.drawImage(B,2*pad+cw,y,cw,topH);y+=topH+pad;
 for(const r of rows){T(`#${r.e.n} BEFORE`,pad,y);T(`#${r.e.n} AFTER`,2*pad+cw,y);y+=lab;const sw=r.gw*A.width,sh=r.gh*A.height;x.drawImage(A,r.x0*A.width,r.y0*A.height,sw,sh,pad,y,cw,r.h);x.drawImage(B,r.x0*B.width,r.y0*B.height,r.gw*B.width,r.gh*B.height,2*pad+cw,y,cw,r.h);y+=r.h+pad}
 return c.toDataURL("image/jpeg",.88)}
async function selfCheck(resultU,G){const sys="You are a strict QA inspector for architectural photo edits. Reply with JSON only.";
 const sh=await sheet(resultU,G);
 const ask=`The picture is a comparison sheet. Top row: LEFT = ORIGINAL photo before editing${st.pre?" (it contains the architect's hand-drawn red marks)":""}, RIGHT = EDITED RESULT. Below, one row per numbered change: LEFT = "#n BEFORE" crop of the original, RIGHT = "#n AFTER" crop of the same spot in the result.
Requested changes:
${G.map(e=>`#${e.n}: ${e.cmd.replace(/ \(architect's Vietnamese note[^)]*\)/,"")} (note: "${e.text}")`).join("\n")}
For EACH change: first describe in at most 6 words what you see in its BEFORE crop ("before") and, separately, in its AFTER crop ("after"); then done = true if the AFTER crop shows the requested change (e.g. the object is gone, replaced or repainted as asked). For a KEEP item, done = true only if that spot is UNCHANGED.
marks_left = true if the EDITED RESULT (top right) or any AFTER crop still shows drawn arrows, outlines, circles, number badges, label boxes or annotation text.
other_changes = "major" only if the EDITED RESULT is a different building/scene or camera compared with the ORIGINAL, "minor" for small differences, else "none".
Then judge the FINISH QUALITY of the EDITED RESULT as a client-ready architectural photo (be strict, look closely at every edited spot):
quality.score 1–10 (10 = flawless, indistinguishable from a real photo and at least as sharp as the ORIGINAL; 7 = good enough for a client; ≤6 = has a visible defect);
quality.marks = leftover arrows/outlines/red number circles/label boxes/annotation text; quality.patch = visible patch, seam, halo, smeared or blurry blotch, flat colour block or cloned texture where something was edited;
quality.distorted = warped/melted vehicles or people, broken or bent fences/railings/poles; quality.garbage_text = gibberish letters, fake signs or watermark added; quality.perspective = edited elements not matching camera perspective, scale, lighting or shadows;
quality.worse = overall sharpness/detail/colour clearly worse than the ORIGINAL; quality.issues = concrete problems in Vietnamese (≤ 20 words, empty if none).
Answer in Vietnamese; "why" at most 10 words. Keep the JSON short and include EVERY numbered change. Format: {"items":[{"n":1,"before":"...","after":"...","done":true,"why":"..."}],"marks_left":false,"marks_why":"","other_changes":"none","quality":{"score":8,"marks":false,"patch":false,"distorted":false,"garbage_text":false,"perspective":false,"worse":false,"issues":""}}`;
 const r=await tmo(callTextM(sys,ask,[sh]),120000,"Hết thời gian chờ AI chấm ảnh");return J(r)}
/* đo thay đổi thật trong vùng ghi chú (0–255): ≈0 nghĩa là AI chưa đụng tới */
async function regionDiff(resultU,G){try{const A=await loadI(st.src),B=await loadI(resultU);const s=256,h=Math.round(s*A.height/A.width);const g=im=>{const c=document.createElement("canvas");c.width=s;c.height=h;c.getContext("2d").drawImage(im,0,0,s,h);return c.getContext("2d").getImageData(0,0,s,h).data};const da=g(A),db=g(B);
 const out=G.map(e=>{let sum=0,n=0;for(const b of e.boxes)for(let y=Math.floor(b.y*h);y<Math.min(h,(b.y+b.h)*h);y++)for(let x=Math.floor(b.x*s);x<Math.min(s,(b.x+b.w)*s);x++){const i=(y*s+x)*4;sum+=(Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2]))/3;n++}return n?sum/n:0});let gs=0;for(let i=0;i<da.length;i+=4)gs+=(Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2]))/3;out.glob=gs/(da.length/4);return out}catch(_){return null}}
/* ---------------- giao diện ---------------- */
const CSS=`#pa-sec .pa-opt{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--t);margin:8px 0 0;cursor:pointer;line-height:1.35}
#pa-sec .pa-opt input{width:auto;margin-top:2px}
#pa-box{margin-bottom:12px}#pa-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}
#pa-bar button{padding:7px 10px;font-size:13px;border:1px solid var(--b);background:var(--p2);color:var(--t);border-radius:9px;min-width:38px}
#pa-bar button.on{background:var(--a);color:#111;border-color:var(--a);font-weight:700}
#pa-bar .pa-col{width:24px;height:24px;min-width:24px;padding:0;border-radius:50%;border:2px solid var(--b)}#pa-bar .pa-col.on{outline:2px solid var(--a);outline-offset:2px}
@media(max-width:420px){#pa-bar button{padding:6px 8px;font-size:12.5px}}#pa-bar .sep{width:1px;height:24px;background:var(--b);margin:0 2px}
#pa-stage{position:relative;border-radius:10px;overflow:hidden;background:#06080b;touch-action:none;user-select:none;-webkit-user-select:none}
#pa-stage img{display:block;width:100%;height:auto;max-height:min(68vh,640px);object-fit:contain;pointer-events:none}
#pa-c{position:absolute;left:0;top:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
#pa-in{position:absolute;z-index:4;display:flex;gap:4px;background:#1a2030f0;border:1px solid var(--a);border-radius:10px;padding:5px;box-shadow:0 6px 24px #0008}
#pa-in input{width:min(260px,58vw);font-size:16px;padding:6px 8px;border-radius:7px;border:1px solid var(--b);background:#0a0c10;color:#fff}
#pa-in button{padding:6px 10px;font-size:13px}
#pa-list{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.pa-row{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:start;border:1px solid var(--b);border-radius:10px;padding:7px 8px;background:var(--p)}
.pa-row.sel{border-color:var(--a)}.pa-n{width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;color:#fff}
.pa-row input{width:100%;font-size:14px;padding:5px 8px}.pa-row small{display:block;color:var(--m);font-size:11.5px;margin-top:3px;line-height:1.35}
.pa-row small i{color:#7fd6a5;font-style:normal}.pa-row .pa-x{padding:4px 8px;background:transparent;border:1px solid var(--b);color:var(--m)}
#pa-hint{font-size:12px;color:var(--m);margin-top:6px}
.pa-card{border:1px solid var(--b);border-radius:12px;padding:10px 12px;margin:10px 0;font-size:13px;background:var(--p)}.pa-card b.ok{color:#22d36b}.pa-card b.no{color:#ff5a5a}
.pa-card ol{margin:6px 0 0 18px;padding:0}.pa-card img{max-width:120px;border-radius:6px;margin:6px 6px 0 0;cursor:zoom-in}`;
function css(){if($("pa-css"))return;const s=document.createElement("style");s.id="pa-css";s.textContent=CSS;document.head.appendChild(s)}
function secH(){return `<div class="sec" id="pa-sec"><h4>✏️ Ghi chú trực tiếp lên ảnh</h4>
<div style="font-size:12.5px;color:var(--m);margin-bottom:8px">Vẽ mũi tên, khoanh vùng, gõ ghi chú ngay trên ảnh (vd: “bỏ xe tải”, “hàng rào hở”). AI sửa đúng từng chỗ, giữ nguyên phần còn lại và xoá sạch dấu vẽ.</div>
<div class="row" style="margin-top:0"><button class="btn" id="pa-tg" style="width:auto;padding:9px 14px;font-size:14px">✏️ Vẽ ghi chú lên ảnh</button><button id="pa-cur" hidden>✏️ Ghi chú lên ảnh kết quả</button></div>
<label class="pa-opt"><input type="checkbox" id="pa-pre"> <span><b>Ảnh này có ghi chú sẵn</b> – ảnh tải lên đã vẽ mũi tên/chữ. Pi sẽ đọc thành danh sách để anh/chị duyệt, rồi tạo ảnh và xoá sạch các dấu đó.</span></label>
<label class="pa-opt"><input type="checkbox" id="pa-lock" checked> <span>Khoá vùng ngoài đánh dấu (ghép lại ảnh gốc ngoài vùng sửa nếu ảnh AI khớp khung)</span></label>
<label class="pa-opt"><input type="checkbox" id="pa-chk" checked> <span>Tự kiểm từng ghi chú & loại ảnh còn sót dấu vẽ (ảnh bị loại không trừ xu)</span></label></div>`}
function boxH(){return `<div id="pa-box" hidden><div id="pa-bar">${TOOLS.map(([k,i,n])=>`<button data-t="${k}" title="${n}" class="${st.tool==k?"on":""}">${i} <span class="pa-tn">${n}</span></button>`).join("")}<span class="sep"></span>
${COLS.map(([c,n])=>`<button class="pa-col${st.col==c?" on":""}" data-c="${c}" title="${n}" style="background:${c}"></button>`).join("")}<span class="sep"></span>
<button id="pa-undo" title="Hoàn tác">↶ Hoàn tác</button><button id="pa-clr" title="Xoá hết">🗑 Xoá hết</button><button id="pa-read" hidden>🔍 Đọc ghi chú trên ảnh</button><button id="pa-view" title="Xem khung kết quả">👁 Kết quả</button></div>
<div id="pa-stage"><img id="pa-i" alt=""><canvas id="pa-c"></canvas></div><div id="pa-hint"></div><div id="pa-list"></div></div>`}
function hint(){const h=$("pa-hint");if(!h)return;const n=st.items.length;h.innerHTML=st.pre&&!n?"Bấm <b>🔍 Đọc ghi chú trên ảnh</b> để Pi đọc các mũi tên & chữ đã vẽ sẵn – hoặc tự vẽ thêm.":({arrow:"Kéo từ chỗ đặt chữ → tới vật cần sửa (đầu mũi tên chỉ vào vật). Thả tay rồi gõ ghi chú.",rect:"Kéo để khoanh khung vùng cần sửa, rồi gõ ghi chú.",ellipse:"Kéo để khoanh tròn vùng cần sửa, rồi gõ ghi chú.",pen:"Vẽ tự do quanh vùng cần sửa, rồi gõ ghi chú.",text:"Bấm vào đúng chỗ cần sửa rồi gõ ghi chú."}[st.tool])+(n?` · ${n} ghi chú – bấm <b>${(W[wTool]||{}).act||"Tạo"}</b> để gửi.`:"")}
function listR(){const L=$("pa-list");if(!L)return;const G=instructions();
 L.innerHTML=st.items.map((it,i)=>{const b=targetBoxes(it),w=b.map(where);const k=(it.text||"").trim();const cmd=k?cmdOf(it):"";
  return `<div class="pa-row${i==st.sel?" sel":""}" data-i="${i}"><div class="pa-n" style="background:${it.type=="read"?"#00a3c4":it.col}">${i+1}</div><div><input data-i="${i}" value="${esc(it.text)}" placeholder="Gõ ghi chú, vd: bỏ xe tải / hàng rào hở">
  <small>${TYPE_VI[it.type]} · ${w.map(x=>x.vi+" ("+x.box+")").join("; ")}${i>0&&!k?` · <a href="javascript:PiAnnot.same(${i})" style="color:var(--a)">giống ghi chú ${i}</a>`:""}</small>${cmd?`<small><i>→ AI hiểu:</i> ${esc(cmd)}</small>`:""}</div><button class="pa-x" data-del="${i}" title="Xoá ghi chú này">✕</button></div>`}).join("")+(G.length?`<small style="color:var(--m);font-size:11.5px">Ghi chú trùng nội dung được gộp thành 1 lệnh nhiều vị trí (${G.length} lệnh).</small>`:"");
 L.querySelectorAll("input[data-i]").forEach(inp=>{inp.oninput=()=>{st.items[+inp.dataset.i].text=inp.value;redraw();hint();goL()};inp.onchange=()=>listR();inp.onfocus=()=>{st.sel=+inp.dataset.i;redraw()}});
 L.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{snap();st.items.splice(+b.dataset.del,1);st.sel=-1;redraw();listR();hint();goL()});hint()}
function snap(){st.hist.push(JSON.stringify({items:st.items,marks:st.marks||[]}));if(st.hist.length>60)st.hist.shift()}
function undo(){const s=st.hist.pop();if(!s)return;const o=JSON.parse(s);st.items=o.items;st.marks=o.marks;st.sel=-1;closeIn();redraw();listR();goL()}
function clearAll(){if(!st.items.length)return;snap();st.items=[];st.marks=[];st.sel=-1;closeIn();redraw();listR();goL()}
function same(i){if(i<1||!st.items[i-1])return;st.items[i].text=st.items[i-1].text;redraw();listR();goL()}
/* ô nhập chữ nổi gần ghi chú vừa vẽ */
function closeIn(){const e=$("pa-in");if(e)e.remove()}
function askText(i){closeIn();const it=st.items[i],stg=$("pa-stage");if(!it||!stg)return;const p=it.type=="arrow"?it.pts[0]:it.pts[0];const d=document.createElement("div");d.id="pa-in";
 d.innerHTML=`<input placeholder="Ghi chú #${i+1}, vd: bỏ xe tải" value="${esc(it.text)}" enterkeyhint="done"><button class="btn" style="width:auto;padding:6px 10px">OK</button>${i>0?`<button title="Dùng lại ghi chú trước">= #${i}</button>`:""}`;
 stg.appendChild(d);const sw=stg.clientWidth,sh=stg.clientHeight;let left=p[0]*sw+10,top=p[1]*sh+10;left=Math.max(4,Math.min(left,sw-d.offsetWidth-4));top=Math.max(4,Math.min(top,sh-d.offsetHeight-4));d.style.left=left+"px";d.style.top=top+"px";
 const inp=d.querySelector("input"),ok=()=>{it.text=inp.value.trim();closeIn();redraw();listR();goL()};inp.oninput=()=>{it.text=inp.value;redraw()};inp.onkeydown=e=>{if(e.key=="Enter"){e.preventDefault();ok()}if(e.key=="Escape")ok()};
 d.querySelectorAll("button")[0].onclick=ok;const b2=d.querySelectorAll("button")[1];if(b2)b2.onclick=()=>{inp.value=st.items[i-1].text||"";ok()};
 d.addEventListener("pointerdown",e=>e.stopPropagation());setTimeout(()=>inp.focus(),30)}
function bindCanvas(){const c=$("pa-c"),im=$("pa-i");if(!c||!im)return;
 const fit=()=>{if(!im.naturalWidth)return;const k=Math.min(1,1800/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);
  /* canvas phủ đúng phần ảnh hiển thị (ảnh có thể bị object-fit:contain) */
  const r=im.getBoundingClientRect(),s=Math.min(r.width/im.naturalWidth,r.height/im.naturalHeight),w=im.naturalWidth*s,h=im.naturalHeight*s;c.style.width=w+"px";c.style.height=h+"px";c.style.left=(r.width-w)/2+"px";c.style.top=(r.height-h)/2+"px";redraw()};
 im.onload=fit;if(im.complete)fit();window.addEventListener("resize",fit);st.fit=fit;
 const pt=e=>{const r=c.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)]};let dn=null;
 c.onpointerdown=e=>{if(e.button>0)return;e.preventDefault();closeIn();const p=pt(e);
  if(st.tool=="text"){snap();st.items.push({type:"text",pts:[p],text:"",col:st.col});redraw();listR();askText(st.items.length-1);return}
  dn=e.pointerId;try{c.setPointerCapture(e.pointerId)}catch(_){}st.draft={type:st.tool,pts:st.tool=="pen"?[p]:[p,p],text:"",col:st.col};redraw()};
 c.onpointermove=e=>{if(dn==null||!st.draft)return;e.preventDefault();const p=pt(e);if(st.draft.type=="pen")st.draft.pts.push(p);else st.draft.pts[1]=p;redraw()};
 const up=e=>{if(dn==null)return;dn=null;const d=st.draft;st.draft=null;if(!d){redraw();return}const b=bboxOf(d.pts);
  if((d.type=="pen"&&d.pts.length<3)||(d.type!="pen"&&Math.max(b.w,b.h)<.015)){redraw();return}
  if(d.type=="pen"&&d.pts.length>400)d.pts=d.pts.filter((_,i)=>i%Math.ceil(d.pts.length/400)==0);snap();st.items.push(d);redraw();listR();askText(st.items.length-1)};
 c.onpointerup=up;c.onpointercancel=up}
function tagGo(){const g=$("wgo");if(!g)return;const n=instructions().length;let t=g.textContent.replace(/\s*·\s*\d+ ghi chú\s*/,"");if(active()&&n)t=t.includes("|")?t.replace(/\s*\|/,` · ${n} ghi chú |`):t+` · ${n} ghi chú`;g.textContent=t}
function goL(){try{goLbl()}catch(_){}tagGo()}
function showBox(on){const b=$("pa-box");if(!b)return;st.on=on;b.hidden=!on;if($("wcmp"))$("wcmp").hidden=on;const tg=$("pa-tg");if(tg)tg.textContent=on?"✔ Xong – xem khung kết quả":"✏️ Vẽ ghi chú lên ảnh";
 if(on){if(!wsrc){b.hidden=true;if($("wcmp"))$("wcmp").hidden=false;st.on=false;wmsg("Vui lòng tải ảnh gốc lên trước, rồi vẽ ghi chú.");return}if(st.src!==wsrc)setSrc(wsrc);setTimeout(()=>st.fit&&st.fit(),30);b.scrollIntoView({block:"nearest",behavior:"smooth"})}hint();goL()}
function setSrc(u){if(st.src===u)return;st.src=u;st.items=[];st.hist=[];st.marks=[];st.sel=-1;st.ai={};const i=$("pa-i");if(i)i.src=u||"";closeIn();listR();goL()}
function active(){return !!(isOn(wTool)&&st.src&&st.src===wsrc&&st.items.some(i=>(i.text||"").trim()))}
let poll;
function mount(k){if(!isOn(k)||!$("wbody"))return;css();if($("pa-sec"))return;
 const up=$("wdrop")&&$("wdrop").closest(".sec");if(!up)return;up.insertAdjacentHTML("afterend",secH());const rp=document.querySelector("#wbody .rp");if(rp)rp.insertAdjacentHTML("afterbegin",boxH());
 st.on=false;st.draft=null;if(st.src!==wsrc){st.src=null;setSrc(wsrc)}else{$("pa-i").src=st.src||""}
 $("pa-tg").onclick=()=>showBox(!st.on);$("pa-view").onclick=()=>showBox(false);$("pa-undo").onclick=undo;$("pa-clr").onclick=clearAll;
 $("pa-pre").checked=st.pre;$("pa-lock").checked=st.lock;$("pa-chk").checked=st.check;$("pa-read").hidden=!st.pre;
 $("pa-pre").onchange=e=>{st.pre=e.target.checked;$("pa-read").hidden=!st.pre;if(st.pre)showBox(true);hint()};
 $("pa-lock").onchange=e=>st.lock=e.target.checked;$("pa-chk").onchange=e=>st.check=e.target.checked;
 $("pa-read").onclick=async()=>{const b=$("pa-read");b.disabled=true;b.textContent="⏳ Pi đang đọc ghi chú…";try{const its=await readMarks();if(!its.length)throw new Error("không thấy ghi chú nào trên ảnh");snap();st.items=st.items.filter(i=>i.type!="read").concat(its);redraw();listR();goL();wmsg(`Pi đọc được ${its.length} ghi chú – kiểm tra/sửa chữ bên dưới rồi bấm tạo.`,1)}catch(e){wmsg("⚠ Không đọc được ghi chú: "+e.message+". Anh/chị có thể tự vẽ lại bằng công cụ bên trên.")}finally{b.disabled=false;b.textContent="🔍 Đọc ghi chú trên ảnh"}};
 $("pa-bar").querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>{st.tool=b.dataset.t;$("pa-bar").querySelectorAll("[data-t]").forEach(x=>x.classList.toggle("on",x==b));hint()});
 $("pa-bar").querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>{st.col=b.dataset.c;$("pa-bar").querySelectorAll("[data-c]").forEach(x=>x.classList.toggle("on",x==b));if(st.sel>=0&&st.items[st.sel]&&st.items[st.sel].type!="read"){st.items[st.sel].col=st.col;redraw();listR()}});
 $("pa-cur").onclick=()=>{if(!wres||wres.type!="img")return;wsrc=wres.data;wsrcs=[wsrc];setSrc(wsrc);showBox(true)};
 bindCanvas();listR();if($("wgo"))$("wgo").onclick=()=>wrun();
 clearInterval(poll);poll=setInterval(()=>{if(!$("pa-sec")){clearInterval(poll);return}if(wsrc!==st.src&&!st.busy){setSrc(wsrc);if(st.on&&!wsrc)showBox(false)}const cur=$("pa-cur");if(cur)cur.hidden=!(wres&&wres.type=="img")},600);
 if(st.items.length&&st.src===wsrc)showBox(true)}
/* ---------------- chạy: tạo ảnh theo ghi chú ---------------- */
function ratioOf(u){return loadI(u).then(i=>{if(typeof nearR=="function")try{return nearR(i.width,i.height)}catch(_){}const g=(a,b)=>b?g(b,a%b):a;const w=i.width,h=i.height,d=g(w,h);return (w/d)+":"+(h/d)})}
function cardH(G,J,extra){const items=(J&&J.items)||[];return `<div class="pa-card"><b>🔎 Tự kiểm theo ghi chú</b>${extra||""}<ol>${G.map(e=>{const r=items.find(x=>+x.n==e.n);return `<li>${esc(e.text)} – ${r?(r.done?'<b class="ok">✓ đạt</b>':'<b class="no">✗ chưa đạt</b>')+(r.before||r.after?` · <span style="color:var(--m)">${esc(r.before||"?")} → ${esc(r.after||"?")}</span>`:"")+(r.why?" · "+esc(r.why):""):"<span style='color:var(--m)'>chưa chấm</span>"}</li>`}).join("")}</ol>${J?`<div style="margin-top:6px">Dấu vẽ còn sót: ${J.marks_left?'<b class="no">CÒN</b>'+(J.marks_why?" – "+esc(J.marks_why):""):'<b class="ok">không</b>'} · Vùng khác bị đổi: ${esc(J.other_changes||"?")}</div>`:""}</div>`}
async function run(){const t=W[wTool];wmsg("");try{wFailClr()}catch(_){}
 if(typeof cost2=="function"&&typeof bal=="function"){const need=cost2(t);if(need>bal()){wmsg(typeof NOXU=="function"?NOXU(need):"Không đủ xu");return}}
 const G0=instructions();if(!G0.length){wmsg("Hãy gõ nội dung cho ít nhất 1 ghi chú.");return}
 const empty=st.items.findIndex(i=>!(i.text||"").trim());if(empty>=0){wmsg(`Ghi chú số ${empty+1} chưa có nội dung – gõ chữ hoặc xoá nó.`);st.sel=empty;listR();return}
 closeIn();showBox(false);$("wtxt").style.display="none";$("wgrid").innerHTML="";$("wspin").classList.add("on");st.busy=1;const t0=Date.now();const tm=setInterval(()=>$("wtimer").textContent=Math.round((Date.now()-t0)/1000)+" giây",500);$("wgo").disabled=true;
 const say=s=>$("wspinT").textContent=s;let log=[];try{IMG_LOG=[]}catch(_){}
 try{const demo=!S.piai_key&&!S.piai_okey&&!(window.PiFree&&PiFree.on());const free=window.PiFree&&PiFree.tier()=="free";
  say("Pi đang hiểu ghi chú…");if(!demo)await aiNormalize();listR();const G=instructions();
  const tier=window.PiFree?PiFree.tier():"own";const multi=tier=="own"||tier=="server";const strict=tier!="free";
  /* Key riêng có OpenAI → sửa bằng GPT Image: quality high, input_fidelity high, mask từ ghi chú, ảnh gửi tới 2048px */
  const useOAI=tier=="own"&&!!S.piai_okey&&(!S.piai_key||(typeof isGptM=="function"&&isGptM(wModel)));
  const ann=await annotated(1600);const clean=await shrink(st.src,useOAI?2048:1600,.95);const ratio=await ratioOf(st.src);
  const oMask=useOAI?await oaiMask(clean):null;
  const user=pEdited&&$("wp")?$("wp").value.trim():"";const prompt=buildPrompt(multi?"multi":"single",user);
  window.PI_ANNOT_LAST={prompt,mode:multi?"multi":"single",openai:useOAI,instructions:G.map(e=>({n:e.n,text:e.text,cmd:e.cmd,marks:e.marks,where:e.where.map(w=>w.vi),bbox:e.boxes})),items:structured(),images:{clean:clean.length,annotated:multi&&!st.pre?ann.url.length:0},mask:maskURL(256,Math.round(256*ann.overlay.height/ann.overlay.width)),oaiMask:oMask?oMask.length:0,pre:st.pre};
  try{wLastP=prompt}catch(_){}
  if(demo){const d=await demoImg(clean,"DEMO · ghi chú");wres={type:"img",data:d};wAll=[d];wshow(wsrc,d);wmsg("Kết quả DEMO – cần gói Miễn phí/Cao cấp hoặc key để AI sửa thật.",1);return}
  let best=null,lastJ=null,lastIss=[],rejected=[];const tries=Math.max(1,st.tries);
  for(let a=1;a<=tries;a++){const mark=(typeof IMG_LOG!="undefined"&&IMG_LOG)?IMG_LOG.length:0;
   say(`Đang sửa ảnh theo ${G.length} ghi chú${tries>1?` (lần ${a}/${tries})`:""}…`);
   const fb=a>1&&lastIss.length?"\nPREVIOUS ATTEMPT WAS REJECTED BY QA – FIX ALL OF THESE: "+lastIss.join("; ")+".":"";
   window.PI_EDIT_RAW=1;if(!multi){window.PI_LOCKED_ONLY=1;window.PI_RAW_PROMPT=1}
   let f0=null;if(useOAI){f0=FORCE_IMG;FORCE_IMG=GPT_IMG_M();window.PI_OAI_OPTS={mask:oMask,quality:"high"}}
   let u;try{window.LAST_FREE_M="";u=await callImage(prompt+fb,clean,ratio,"2K",multi&&!st.pre?[ann.url]:[])}
   catch(e){if(a>1&&rejected.length&&!e.nosrc){console.warn("[PiAnnot] lần",a,"lỗi",e.message);log.push({a,ok:false,why:["không tạo lại được: "+e.message]});break}throw e}
   finally{window.PI_EDIT_RAW=0;window.PI_LOCKED_ONLY=0;window.PI_RAW_PROMPT=0;if(useOAI){FORCE_IMG=f0;window.PI_OAI_OPTS=null}}
   /* chặn ảnh vẽ lại từ đầu (nguồn không giữ ảnh gốc) */
   if(/pollinations/i.test(String(window.LAST_FREE_M||""))){const e=new Error(window.PIQ_NOSRC_MSG||"Nguồn không giữ ảnh gốc – không trả ảnh.");e.nosrc=1;throw e}
   const raw=u;let note="",F=null;
   say("Hoàn thiện ảnh: ghép mask viền mềm, khớp màu, độ phân giải gốc…");
   try{if(st.lock){F=await finish(u)}else{const r=await PiQ.upTo(u,st.src);F={url:r.url,framed:false,w:r.w,h:r.h,up:r.up,note:`ảnh ${r.from.join("×")}→${r.w}×${r.h}px`}}u=F.url;note=F.note}catch(e){note="chưa hoàn thiện được: "+e.message}
   const lo=st.pre?await redLeft(u,st.src,[{x:0,y:0,w:1,h:1}]):await leftover(u,ann.overlay);
   const sr=window.PiQ?await PiQ.sharpRatio(st.src,raw,G.map(e=>e.boxes[0])):[];
   let J=null,why=[],iss=[];if(st.check){say("Tự kiểm từng ghi chú + độ hoàn thiện…");try{J=await selfCheck(u,G)}catch(e){console.warn(e);note+=(note?" · ":"")+"chưa tự kiểm được bằng AI ("+(e.nocheck?"hết nguồn chấm miễn phí":e.message)+")"}}
   if(lo!=null&&lo>.35){why.push(`còn sót dấu vẽ (${Math.round(lo*100)}% nét vẽ vẫn hiện)`);iss.push("annotation marks are still visible – erase every arrow, outline, number circle and label completely");J=J||{items:[]};J.marks_left=true}
   const rd=await regionDiff(u,G);if(rd){const thr=Math.max(6,.35*(rd.glob||0));const still=G.filter((e,i)=>!e.keep&&rd[i]<thr).map(e=>e.n);if(still.length){why.push("vùng ghi chú "+still.join(", ")+" gần như không đổi");still.forEach(n=>{const e=G.find(g=>g.n==n);iss.push(`change #${n} was NOT applied at all (${e.where.map(w=>w.en).join(", ")}): ${e.cmd.replace(/ \(≈[^)]*\)/,"")}`)});J=J||{items:[]};still.forEach(n=>{const it=(J.items||[]).find(x=>+x.n==n);if(it){it.done=false;it.why="Ảnh không đổi ở vùng này"}else(J.items=J.items||[]).push({n,done:false,why:"Ảnh không đổi ở vùng này"})})}}
   if(J){if(J.marks_left&&!why.some(w=>/dấu vẽ/.test(w))){why.push("AI chấm: còn sót dấu vẽ/chữ ghi chú"+(J.marks_why?" ("+J.marks_why+")":""));iss.push("annotation marks/labels still visible"+(J.marks_why?" ("+J.marks_why+")":""))}const bad=(J.items||[]).filter(x=>x.done===false&&!/không đổi ở vùng này/.test(x.why||""));const hard=[],soft=[];
     /* nguồn chấm miễn phí (8B) hay chấm sai: nếu vùng đó đã đổi rõ (≥12) thì chỉ cảnh báo; gói trả phí/key riêng: chấm nghiêm */
     bad.forEach(x=>{const i=G.findIndex(e=>e.n==+x.n),d=rd&&i>=0?rd[i]:null;(strict||d==null||d<12?hard:soft).push(x.n)});
     if(hard.length){why.push("chưa đạt ghi chú "+hard.join(", "));hard.forEach(n=>{const e=G.find(g=>g.n==n),x=bad.find(b=>+b.n==n);if(e)iss.push(`change #${n} not done correctly${x&&x.why?" (QA: "+x.why+")":""}: ${e.cmd.replace(/ \(≈[^)]*\)/,"")}`)})}
     if(soft.length)note+=(note?" · ":"")+"AI chấm nghi ngờ ghi chú "+soft.join(", ")+" dù vùng đó đã đổi rõ – anh/chị xem lại bằng mắt";if(J.other_changes=="major"){why.push("đổi quá nhiều vùng không đánh dấu");iss.push("unmarked areas changed – keep everything outside the marked spots identical to IMAGE 1")}
     /* độ hoàn thiện */
     const q=J.quality;if(q&&typeof q=="object"){const FL=[["marks","còn dấu vẽ/số tròn đỏ/chữ ghi chú","leftover annotation marks, red number circles or label text"],["patch","lộ vết vá/mảng mờ","visible patch, seam, halo or blurry smeared blotch at the edited spots – rebuild them with crisp real texture"],["distorted","vật thể méo/gãy (xe, người, hàng rào)","distorted or broken objects (vehicles, people, fences/railings) – make them straight, complete and realistic"],["garbage_text","chữ rác","garbage/fake text or signage – remove it"],["perspective","lệch phối cảnh/ánh sáng","edited elements do not match the camera perspective, scale, lighting or shadows"],["worse","chất lượng kém hơn ảnh gốc","overall result is less sharp/detailed than the original – keep full original sharpness"]];
      const on=FL.filter(([k])=>q[k]===true);const sc=+q.score||0;const minS=strict?7:5;
      const hardQ=strict?on:on.filter(([k])=>k=="marks");if(hardQ.length||(sc&&sc<minS)){why.push("chưa hoàn thiện: "+(hardQ.map(f=>f[1]).join(", ")||"điểm "+sc+"/10")+(q.issues?" – "+q.issues:""));hardQ.forEach(f=>iss.push(f[2]));if(sc&&sc<minS)iss.push(`finish quality only ${sc}/10${q.issues?" ("+q.issues+")":""} – deliver a flawless photoreal result`)}
      else if(on.length)note+=(note?" · ":"")+"AI chấm lưu ý: "+on.map(f=>f[1]).join(", ")+" – anh/chị xem lại bằng mắt"}}
   log.push({a,ok:!why.length,why,note,lo,sharp:sr.map(v=>v==null?null:+v.toFixed(2)),finish:F&&{framed:F.framed,w:F.w,h:F.h,up:F.up,col:F.col,grain:F.grain,feather:F.feather},oai:window.PI_OAI_LAST||null,rd:rd&&{each:rd.map(v=>+v.toFixed(1)),glob:+(rd.glob||0).toFixed(1)},check:J,checker:typeof LAST_OAI!="undefined"&&LAST_OAI?LAST_OAI:(window.LAST_FREE_CHECK||""),model:window.LAST_FREE_M||(typeof LAST_IMG_M!="undefined"?LAST_IMG_M:""),feedback:fb});lastJ=J;lastIss=iss;
   if(!why.length){best={u,J,note,dim:F&&F.w?F.w+"×"+F.h+"px":""};break}
   rejected.push({u,why,J});try{if(IMG_LOG)IMG_LOG.length=mark}catch(_){}/* ảnh bị loại: không tính xu */}
  window.PI_ANNOT_LAST.log=log;
  if(!best){const r=rejected[rejected.length-1];wres=null;wAll=[];wFail("Ảnh bị loại sau tự kiểm: "+r.why.join("; ")+". Không trừ xu – bấm tạo lại hoặc ghi chú rõ hơn.");
   $("wtxt").style.display="block";$("wtxt").innerHTML=cardH(G,r.J,`<div style="color:#ff8a8a;margin-top:4px">${esc(r.why.join("; "))}</div>`)+`<div class="pa-card">Ảnh bị loại (bấm để xem, không dùng làm kết quả): ${rejected.map((x,i)=>`<img src="${x.u}" title="Lần ${i+1}" onclick="zImg.src=this.src;zDlg.showModal()">`).join("")}</div>`;return}
  wres={type:"img",data:best.u};wAll=[best.u];wshow(wsrc,best.u);
  $("wtxt").style.display="block";$("wtxt").innerHTML=cardH(G,best.J,best.note?`<div style="color:var(--m);margin-top:4px">${esc(best.note)}</div>`:"");
  const c=typeof runCost=="function"?runCost(t):0;if(c&&typeof spend=="function"){const lg=IMG_LOG||[];spend(c,{tool:wTool,tab:"Ghi chú",q:"",cnt:lg.length||1,unit:typeof tUnit=="function"?tUnit(t,lg[0]):c,m:lg[0]||""})}
  wmsg((free?"Gói Miễn phí · 0 xu · ":"")+"Đã sửa theo "+G.length+" ghi chú"+(window.LAST_FREE_M&&free?" · nguồn: "+window.LAST_FREE_M:"")+(best.J?" · đạt tự kiểm ghi chú + độ hoàn thiện":"")+(best.dim?" · "+best.dim+" JPEG 95%":""),1);
  try{await histSave(wres)}catch(_){}}
 catch(e){console.warn(e);const fm=typeof friendlyErr=="function"?friendlyErr(e):e.message;wmsg("⚠ "+fm+" · Không trừ xu.");wres=null;wAll=[];try{wFail(fm)}catch(_){}}
 finally{try{IMG_LOG=null}catch(_){}st.busy=0;clearInterval(tm);$("wspin").classList.remove("on");$("wgo").disabled=false;const cur=$("pa-cur");if(cur)cur.hidden=!(wres&&wres.type=="img");goL()}}
/* ---------------- gắn vào app ---------------- */
function install(){if(typeof toolUI!="function"||typeof wrun!="function")return setTimeout(install,200);
 const _t=toolUI;toolUI=function(k){const r=_t.apply(this,arguments);try{mount(k)}catch(e){console.warn("[PiAnnot]",e)}return r};
 const _w=wrun;wrun=async function(){if(active())return run();if(st.on){closeIn();showBox(false)}return _w.apply(this,arguments)};
 const _g=goLbl;goLbl=function(){const r=_g.apply(this,arguments);try{tagGo()}catch(_){}return r};
 try{if(typeof wTool!="undefined"&&isOn(wTool)){mount(wTool)}}catch(_){}}
install();
return {_sheet:sheet,_check:selfCheck,_lock:lockOutside,_finish:finish,_oaiMask:oaiMask,_rd:regionDiff,st,mount,instructions,buildPrompt,structured,where,rule,maskURL,readMarks,showBox,same,active,_run:run};
})();
