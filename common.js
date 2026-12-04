const $=s=>document.querySelector(s),D=$('#dlg');
const H=[];for(let h=6;h<22;h++)H.push(h);
const fmt=n=>Number(n).toLocaleString('vi-VN')+'đ';
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const vd=d=>d.split('-').reverse().join('/');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LOAI=[[1,'Bóng đá'],[2,'Cầu lông'],[3,'Pickleball']]; // khớp bảng loai_san trong schema.sql
const on=c=>c.trang_thai=='Hoạt động';
const price=(c,h)=>h>=17&&h<21?+c.gia_cao_diem:+c.gia_thuong;
function isPast(d,h){const t=today();return d<t||(d==t&&h<=new Date().getHours())}
const initial=n=>(String(n).trim().split(/\s+/).pop()||'?')[0].toUpperCase();
const cls=s=>s=='Đã check-in'?'ci':s=='Đã hủy'?'x':'ok';
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,3200)}
function dlg(h){D.innerHTML=h;D.showModal()}
async function go(f){try{await f()}catch(e){toast(e.message||'Có lỗi xảy ra.')}}


const A={close:()=>D.close()},C={};
document.addEventListener('click',e=>{const t=e.target.closest('[data-a]');if(t&&A[t.dataset.a])go(()=>A[t.dataset.a](t.dataset))});
document.addEventListener('change',e=>{const c=e.target.dataset.c;if(c&&C[c])go(()=>C[c](e.target))});

// ---- header / footer riêng cho từng trang ----
const T={khach:['Đặt sân thể thao trực tuyến','Sport Cloud: đặt sân nhanh, không lo trùng giờ.'],
 letan:['Khu vực lễ tân','Khu vực dành cho nhân viên lễ tân. Hãy đăng xuất khi rời quầy.'],
 quanly:['Khu vực quản lý','Khu vực dành cho quản lý: doanh thu, sân và giá.'],
 login:['Đăng nhập nhân viên','Nhóm 5, Khoa Công nghệ thông tin, Trường Đại học Quy Nhơn.']};
async function shell(cur,vt){
 if(vt===undefined){vt=null;try{vt=(await api('me')).vai_tro}catch(e){}}
 const nav=[['index.html','Đặt sân','khach']];
 if(vt=='LeTan'||vt=='QuanLy')nav.push(['staff.html','Lễ tân','letan']);
 if(vt=='QuanLy')nav.push(['manager.html','Quản lý','quanly']);
 if(!vt)nav.push(['login.html','Nhân viên','login']);
 $('#hdr').innerHTML=`<header><div class="top"><div class="brand"><b>Sport Cloud</b><span>${T[cur][0]}</span>${vt?`<button class="out" data-a="logout">Đăng xuất</button>`:''}</div><nav class="roles">${nav.map(([h,l,k])=>`<a href="${h}" class="${cur==k?'on':''}">${l}</a>`).join('')}</nav></div></header>`;
 $('#ftr').innerHTML=`<footer>© ${new Date().getFullYear()} Sport Cloud. ${T[cur][1]}</footer>`;
 document.title=T[cur][0]+' | Sport Cloud';
 return vt;
}
A.logout=async()=>{await API.logout();location.href='login.html'};
async function guard(roles){ // chỉ cho vai trò phù hợp vào trang, ngược lại chuyển về trang đăng nhập
 const vt=(await api('me')).vai_tro;
 if(!roles.includes(vt)){location.replace('login.html?to='+encodeURIComponent(location.pathname.split('/').pop()));return null}
 return vt;
}
function fail(e){$('#main').innerHTML='<p class="empty">'+esc(e.message)+'<br>Nếu chưa chạy được, hãy bật Apache và MySQL trong XAMPP rồi mở trang qua http://localhost/sport-cloud/ (không mở trực tiếp file).</p>'}
