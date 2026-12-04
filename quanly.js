const ui={courts:[],stats:null,cid:null};
const loadCourts=async()=>{ui.courts=await API.courts()};
async function load(){await loadCourts();ui.stats=await API.stats()}
const reload=async()=>{await load();R()};
function R(){$('#main').innerHTML=mgr()}
function mgr(){
 const s=ui.stats||{doanh_thu:0,luot_dat:0,lap_day_hom_nay:0,theo_san:[]};
 const mx=Math.max(1,...s.theo_san.map(x=>+x.doanh_thu));
 let h=`<div class="kpis"><div class="kpi"><b>${fmt(s.doanh_thu)}</b><span>Doanh thu (không tính lịch đã hủy)</span></div><div class="kpi"><b>${s.luot_dat}</b><span>Lượt đặt</span></div><div class="kpi"><b>${s.lap_day_hom_nay}%</b><span>Lấp đầy sân hôm nay</span></div></div>`;
 h+='<h2>Doanh thu theo sân</h2>'+s.theo_san.map(x=>`<div class="rv"><span>${esc(x.ten)}</span><i style="width:${Math.max(2,+x.doanh_thu/mx*100)}%"></i><b>${fmt(x.doanh_thu)}</b></div>`).join('');
 h+='<h2>Quản lý sân và giá</h2>'+ui.courts.map(c=>`<div class="mc"><b>${esc(c.ten)}<small style="display:block;font-weight:400;color:var(--mut)">${esc(c.mon)}</small></b><label>Giá thường<input type="number" min="1000" step="1000" data-c="price" data-cid="${c.id}" data-f="gia_thuong" value="${c.gia_thuong}"></label><label>Giá cao điểm<input type="number" min="1000" step="1000" data-c="price" data-cid="${c.id}" data-f="gia_cao_diem" value="${c.gia_cao_diem}"></label><button class="ghost" data-a="maint" data-v="${c.id}">${on(c)?'Bảo trì':'Mở lại'}</button><button class="danger" data-a="del" data-v="${c.id}">Xóa</button></div>`).join('');
 h+=`<h2>Thêm sân mới</h2><div class="bar"><label>Tên sân<input id="nn" placeholder="Sân 5 người A2"></label><label>Môn<select id="ns">${LOAI.map(([i,t])=>`<option value="${i}">${t}</option>`).join('')}</select></label><label>Giá thường<input id="n1" type="number" value="250000" step="1000"></label><label>Giá cao điểm<input id="n2" type="number" value="350000" step="1000"></label><button class="pri" data-a="addcourt">Thêm sân</button></div>`;
 return h;
}
const saveCourt=(c,o)=>API.saveCourt({id:c.id,ten:c.ten,id_loai_san:c.id_loai_san,gia_thuong:c.gia_thuong,gia_cao_diem:c.gia_cao_diem,trang_thai:c.trang_thai,...o});
Object.assign(A,{
 maint:async d=>{const c=ui.courts.find(x=>x.id==d.v);await saveCourt(c,{trang_thai:on(c)?'Bảo trì':'Hoạt động'});if(ui.cid==c.id)ui.cid=null;await reload()},
 del:async d=>{await API.deleteCourt(+d.v);await reload();toast('Đã xóa sân')},
 addcourt:async()=>{const ten=$('#nn').value.trim(),p1=+$('#n1').value,p2=+$('#n2').value;
  if(!ten)return toast('Vui lòng nhập tên sân.');
  if(!(p1>0&&p2>0))return toast('Giá phải lớn hơn 0.');
  await API.saveCourt({ten,id_loai_san:+$('#ns').value,gia_thuong:p1,gia_cao_diem:p2});await reload();toast('Đã thêm '+ten)}
});
Object.assign(C,{
 price:async t=>{const v=+t.value,c=ui.courts.find(x=>x.id==+t.dataset.cid);if(!(v>0))return toast('Giá phải lớn hơn 0.');
  await saveCourt(c,{[t.dataset.f]:v});await loadCourts();toast('Đã lưu giá')}
});
(async()=>{try{const vt=await guard(['QuanLy']);if(!vt)return;await shell('quanly',vt);await load();R()}catch(e){fail(e)}})();
