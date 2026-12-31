// node test_client.cjs PATH_TO_PATCHED_ERP
const vm = require("node:vm"), fs = require("node:fs"), assert = require("node:assert/strict");
const path = require("node:path");
const code = fs.readFileSync(path.join(process.argv[2], "static/js/api.js"), "utf8");
function storage(){
  const map = new Map();
  return { getItem:key=>map.get(key)||null, setItem:(key,v)=>map.set(key,v),
    removeItem:key=>map.delete(key),values:()=>[...map.values()] };
}
let role="STUDENT", now=10000, rejectWrite=false, writes=[], reads=0;
const profile={name:"Synthetic Test",prn_no:"TEST123",email:"test@example.invalid",id:11,role,user_id:31};
const mock=async (url, opt)=>{
  assert.match(url,/^\/api\//);
  if (url==='/api/auth/login') return Response.json({success:true,user:{...profile,role},token:"synthetic"});
  if (!url.includes("pending_students/")) assert.equal(opt.headers.get("Authorization"),"Bearer synthetic");
  if(url==='/api/auth/me')return Response.json({success:true,role});
  if(url==='/api/sync'){
    reads++;
    if(opt.headers.get("If-None-Match")==='"rev1"')return new Response(null,{status:304});
    return Response.json({db:{students:[profile],teachers:[],certificates:[],timetable:[],assignments:[],assignment_submissions:[]}}, {headers:{ETag:'"rev1"'}});
  }
  if (opt.method!=="GET") {
    writes.push({url,method:opt.method});
    if (rejectWrite)return Response.json({message:"denied"},{status:403});
    if(url==="/api/assignments")return Response.json({success:true,assignment:{id:"from-server"}});
    return Response.json({success:true});
  }
  throw new Error("Unexpected read");
};
const context=vm.createContext({console,fetch:mock,Headers,queueMicrotask,localStorage:storage(),sessionStorage:storage(),
  Date: class extends Date { static now(){return now} }});
vm.runInContext(code+'\nthis.client=API;',context);
const {client,localStorage,sessionStorage}=context;
(async()=>{
  assert.equal(context.getLocalDB().students.length,0);
  assert.equal(context.getLocalDB().users.length,0);
  await assert.rejects(client.get("/api/student/dashboard"));
  await client.post("/api/auth/register-student",{...profile,roll_no:"2",password:"Synthetic-only-123!"});
  assert.equal(writes.pop().url,"/api/records/pending_students/test_at_example_invalid");
  assert.ok(![...localStorage.values(),...sessionStorage.values()].join("").includes("Synthetic-only-123!"));
  await client.post("/api/auth/logout");
  await client.post("/api/auth/login",{});
  await Promise.all([context.fetchCloudDB(),context.fetchCloudDB()]);
  assert.equal(reads,1);
  assert.equal((await client.get("/api/auth/me")).user.role,"STUDENT");
  now+=2500;
  assert.equal((await context.fetchCloudDB()).students[0].id,11);
  assert.equal(reads,2);
  rejectWrite=true;
  await assert.rejects(client.post("/api/student/certificates",{title:"Test",event_name:"Test"}),/denied/);
  assert.equal(context.getLocalDB().certificates.length,0);
  rejectWrite=false;
  writes=[];
  await client.post("/api/student/certificates",{title:"Test",event_name:"Test"});
  assert.equal(writes.length,1);
  assert.match(writes.pop().url,/^\/api\/records\/certificates\/\d+$/);
  await client.post("/api/auth/logout");
  assert.equal(localStorage.getItem("auth_token"),null);
  assert.equal(context.getLocalDB().students.length,0);
  role="HOD";
  await client.post("/api/auth/login",{});
  const result=await client.post("/api/assignments",{title:"Worksheet",subject:"Test",issue_date:"2027-01-01",due_date:"2027-01-02"});
  assert.equal(result.assignment.id,"from-server");
  assert.equal(writes.length,1);
  assert.equal(writes.pop().url,"/api/assignments");
  await client.post("/api/hod/students/11/approve",{email:profile.email});
  assert.equal(writes.length,1);
  assert.equal(writes.pop().url,"/api/records/student_approvals/test_at_example_invalid");
  await client.post("/api/timetable",{subject_name:"Test"});
  assert.equal(writes.pop().url,"/api/records/timetable");
  console.log("Client integration checks passed (simulated API).");
})().catch(err=>{console.error(err);process.exitCode=1});

