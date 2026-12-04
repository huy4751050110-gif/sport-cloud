const DEST={LeTan:['staff.html'],QuanLy:['manager.html','staff.html']};
$('#lf').addEventListener('submit',async e=>{
 e.preventDefault();const err=$('#le');err.textContent='';
 try{
  const x=await API.login($('#lu').value.trim(),$('#lp').value);
  if(!x.vai_tro)throw new Error('Máy chủ trả về dữ liệu không hợp lệ.');
  const to=new URLSearchParams(location.search).get('to');
  location.href=(DEST[x.vai_tro]||[]).includes(to)?to:DEST[x.vai_tro][0];
 }catch(ex){err.textContent=ex.message}
});
shell('login');
