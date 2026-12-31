const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const row = {id:7, name:'Example', roll_no:'3', division_id:2, status:'APPROVED', prn_no:'TEST1', is_activated:true};
const elements = {};
const get = id => elements[id] ||= {dataset:{}, focus(){}, select(){}, isConnected:true, querySelector:()=>get('submit')};
let modal, write, duplicate=true;
Object.assign(get('modal-edit-prn'), {
  classList:{add(){}}, showModal(){modal='modal-edit-prn'}, close(){modal=null}
});
const context = {
  fetchCloudDB: async()=>{}, getLocalDB:()=>({students:[row], users:[]}),
  escapeHtml:String, document:{getElementById:get}, openModal:id=>modal=id, closeModal:()=>modal=null,
  Toast:{success(){},error:assert.fail}, saveRecord:async(...args)=>{
    write=args;
    if(duplicate) throw Error('Duplicate PRN');
    row.prn_no=args[3].prn_no;
  }
};
const view = vm.runInNewContext(fs.readFileSync('static/js/views/hod.js','utf8')+'\nHodView',context);
(async()=>{
  const html=await view.renderStudents();
  assert.match(html,/data-student="7" data-prn="TEST1"/);
  view.openPrnEditor({dataset:{student:'7',prn:'TEST1'}});
  assert.equal(get('edit-prn-value').value,'TEST1');
  get('edit-prn-value').value='test-2';
  const event={preventDefault(){},currentTarget:get('form-edit-prn')};
  await view.savePrn(event);
  assert.equal(modal,'modal-edit-prn');
  assert.equal(get('edit-prn-error').textContent,'Duplicate PRN');
  assert.equal(get('submit').disabled,false);
  duplicate=false;
  await view.savePrn(event);
  assert.deepEqual(JSON.parse(JSON.stringify(write)),['activated_students','7','PATCH',{expected_prn:'TEST1',prn_no:'TEST-2'}]);
  assert.equal(modal,null);
  assert.match(get('view-container').innerHTML,/data-prn="TEST-2"/);
  console.log('PRN form simulation passed');
})();
