/* ===== ค่าตั้งต้นและฟังก์ชันที่ใช้ร่วมกันทุกหน้า ===== */
const SUPABASE_URL='https://ygljwvngagczoqyoydtt.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_zmt60SI6fgiauS2c00sffw_l95cVhmo';
const MODEL_URL='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/';
const MATCH_THRESHOLD=0.5; // ยิ่งต่ำยิ่งเข้มงวด

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ok=r=>{if(r.error)throw r.error;return r.data};
const fmt=t=>new Date(t).toLocaleString('th-TH',{dateStyle:'short',timeStyle:'short'});
const dkey=t=>new Date(t).toLocaleDateString('sv');
const dur=ms=>{const m=Math.round(ms/60000);return m?`${Math.floor(m/60)} ชม. ${m%60} น.`:'-'};
function say(id,text,good){const e=$(id);e.className='msg '+(good?'ok':'no');e.textContent=text}
function pill(text,cls){const e=$('st');if(e){e.textContent=text;e.className='pill '+(cls||'')}}
async function run(btn,msgId,fn){btn.disabled=true;try{await fn()}catch(e){say(msgId,e.message||String(e),0)}finally{btn.disabled=false}}
function download(name,rows){
 const csv='\ufeff'+rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=name;a.click();
}
function seg(id,onPick){
 const c=$(id);
 c.onclick=e=>{const b=e.target.closest('button');if(!b)return;c.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));onPick(b)};
}

/* ===== หัวเว็บ + เมนูนำทางระหว่างหน้า ===== */
function mountHeader(active){
 const pages=[['index.html','เข้า-ออกห้องสมุด'],['register.html','ลงทะเบียนใบหน้า'],['admin.html','บรรณารักษ์']];
 $('top').innerHTML=`<div><h1>📚 ระบบเข้า-ออกห้องสมุด</h1>
  <span class="seg">${pages.map(([h,t])=>`<a href="${h}" class="${h===active?'on':''}">${t}</a>`).join('')}</span>
  <span id="st" class="pill">กำลังเชื่อมต่อ…</span></div>`;
}

/* ===== Supabase ===== */
const S={members:{},faces:{},logs:[],mlogs:[],session:null};
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
async function loadBase(){
 const [m,f]=await Promise.all([
  sb.from('members').select('*').order('member_id'),
  sb.from('faces').select('member_id,embedding')]);
 S.members={};ok(m).forEach(r=>S.members[r.member_id]={id:r.member_id,name:r.name});
 S.faces={};ok(f).forEach(r=>S.faces[r.member_id]=r.embedding);
}
const recordAccess=async(m,method)=>ok(await sb.rpc('record_access',{p_member:m.id,p_method:method}));
const configured=()=>{if(SUPABASE_URL.includes('YOUR-')){pill('ยังไม่ได้ตั้งค่า SUPABASE_URL / KEY','bad');return false}return true};
const connect=fn=>loadBase().then(()=>{pill('เชื่อมต่อ Supabase แล้ว','ok');if(fn)return fn()}).catch(e=>pill('เชื่อมต่อไม่สำเร็จ: '+e.message,'bad'));

/* ===== กล้อง + จดจำใบหน้า ===== */
let stream=null,modelsReady=null;
function mountCamera(el){
 el.innerHTML=`<div class="card"><h2>กล้อง / รูปภาพใบหน้า</h2>
  <video id="vid" class="hide" autoplay playsinline muted></video>
  <div class="row"><button id="bcam">เปิดกล้อง</button><input type="file" id="ffile" accept="image/*" capture="user" style="max-width:340px"></div>
  <div class="mu" id="mdl" style="margin-top:8px">โมเดลจดจำใบหน้าจะโหลดเมื่อใช้งานครั้งแรก</div></div>`;
 $('bcam').onclick=async()=>{
  try{
   if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;$('vid').classList.add('hide');$('bcam').textContent='เปิดกล้อง';return}
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}});
   $('vid').srcObject=stream;$('vid').classList.remove('hide');$('bcam').textContent='ปิดกล้อง';
  }catch(e){$('mdl').textContent='เปิดกล้องไม่ได้ ('+e.message+') ใช้การเลือกรูปแทนได้'}
 };
}
function loadModels(){
 if(!window.faceapi)throw new Error('โหลดไลบรารีจดจำใบหน้าไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต');
 return modelsReady||(modelsReady=(async()=>{
  $('mdl').textContent='กำลังโหลดโมเดลจดจำใบหน้า…';
  await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)]);
  $('mdl').textContent='โมเดลพร้อมใช้งาน';
 })().catch(e=>{modelsReady=null;$('mdl').textContent='โหลดโมเดลไม่สำเร็จ';throw e}));
}
async function imageSource(){
 if(stream)return $('vid');
 const f=$('ffile').files[0];
 if(!f)throw new Error('กรุณาเปิดกล้อง หรือเลือกรูปใบหน้าก่อน');
 const im=new Image();im.src=URL.createObjectURL(f);await im.decode();return im;
}
async function getDescriptor(){
 await loadModels();
 const src=await imageSource();
 const r=await faceapi.detectSingleFace(src,new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();
 if(!r)throw new Error('ไม่พบใบหน้าในภาพ ลองใหม่ให้เห็นหน้าชัดขึ้น');
 return Array.from(r.descriptor);
}
