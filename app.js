(()=>{"use strict";
const $=id=>document.getElementById(id),input=$("zipFile"),drop=$("dropZone"),analyze=$("analyze");
let selectedFile=null,followersList=[],followingList=[],notFollowingBack=[],activeList="notBack",visibleRows=100,currentRunId=null,currentClient=null;
const MAX_ZIP=50*1024*1024,MAX_FILES=5000,MAX_EXPANDED=100*1024*1024,MAX_ENTRY=25*1024*1024,MAX_RELATIONSHIPS=100000,BATCH_SIZE=500;
const SUPABASE_URL="https://sntdiezekonakdpelijq.supabase.co",SUPABASE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNudGRpZXpla29uYWtkcGVsaWpxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNzMyODYsImV4cCI6MjExMjk0OTI4Nn0.HI_NSZmTZE6FleKFRsD6mi2Q8GB7K89GRze2UnU5qXs";
let historyClient=null;
function getClient(){if(!window.supabase||typeof window.supabase.createClient!=="function")throw new Error("Database library did not load. Refresh and try again.");if(!historyClient)historyClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);return historyClient}
const setText=(id,value)=>{const el=$(id);if(el)el.textContent=String(value)};
function cleanUsername(value){if(typeof value!=="string")return null;const v=value.normalize("NFKC").trim().replace(/^@/,"").toLowerCase();return /^[a-z0-9._]{1,30}$/.test(v)?v:null}
function usernameFromInstagramUrl(href){try{const url=new URL(href,"https://www.instagram.com/"),host=url.hostname.toLowerCase();if(host!=="instagram.com"&&!host.endsWith(".instagram.com"))return null;const parts=url.pathname.split("/").filter(Boolean),candidate=parts.length===1?parts[0]:(parts.length===2&&parts[0].toLowerCase()==="_u"?parts[1]:"");return cleanUsername(decodeURIComponent(candidate))}catch{return null}}
function nameFromEntry(entry){if(typeof entry==="string")return cleanUsername(entry);if(!entry||typeof entry!=="object")return null;const obj=entry,data=Array.isArray(obj.string_list_data)?obj.string_list_data:[];for(const item of data){if(item&&typeof item==="object"&&typeof item.href==="string"){const value=usernameFromInstagramUrl(item.href);if(value)return value}}for(const item of data){if(item&&typeof item==="object"&&typeof item.value==="string"){const value=cleanUsername(item.value);if(value)return value}}for(const key of ["username","value","title"]){const value=cleanUsername(obj[key]);if(value)return value}for(const key of ["profile","user","account"]){const nested=obj[key];if(nested&&typeof nested==="object"){const value=nameFromEntry(nested);if(value)return value}}return null}
function rowsForType(data,type,path){if(Array.isArray(data))return data;if(!data||typeof data!=="object")throw new Error("Unexpected data format in "+path+".");const obj=data,expected=type==="followers"?["relationships_followers","followers"]:["relationships_following","following"],opposite=type==="followers"?["relationships_following","following"]:["relationships_followers","followers"];for(const key of expected)if(Array.isArray(obj[key]))return obj[key];if(opposite.some(key=>Array.isArray(obj[key])))throw new Error("The wrong relationship list appears inside "+path+".");throw new Error("Could not identify the "+type+" list inside "+path+".")}
function findListFiles(paths,type,extension){const re=type==="followers"?/^followers?(?:_\d+)?\./i:/^following(?:_\d+)?\./i;const matches=paths.filter(path=>{const normalized=path.replace(/\\/g,"/"),base=normalized.split("/").pop();return re.test(base)&&base.toLowerCase().endsWith("."+extension)});const official=matches.filter(path=>/(^|\/)followers_and_following(\/|$)/i.test(path.replace(/\\/g,"/")));const safe=official.length?official:matches.filter(path=>!/(^|\/)threads?(\/|$)/i.test(path.replace(/\\/g,"/")));return safe.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))}
function parseHtmlNames(markup,path){const names=new Set(),reserved=new Set(["accounts","about","developer","directory","direct","explore","legal","p","privacy","reel","reels","stories","tv","web"]);let hrefs=[];if(typeof DOMParser!=="undefined"){const doc=new DOMParser().parseFromString(markup,"text/html");hrefs=[...doc.querySelectorAll("a[href]")].map(anchor=>anchor.getAttribute("href"))}else{const anchors=markup.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi);hrefs=[...anchors].map(match=>match[1]??match[2]??"")}for(const raw of hrefs){const name=usernameFromInstagramUrl(raw);if(name&&!reserved.has(name))names.add(name)}if(!names.size)throw new Error("No Instagram profile links could be read from "+path+".");return [...names]}
function extractRecord(entry){
 if(typeof entry==="string"){const username=cleanUsername(entry);return{username,invalid:!username,conflict:false}}
 if(!entry||typeof entry!=="object")return{username:null,invalid:true,conflict:false};
 const candidates=[],data=Array.isArray(entry.string_list_data)?entry.string_list_data:[];
 for(const item of data){if(!item||typeof item!=="object")continue;if(typeof item.href==="string"){const value=usernameFromInstagramUrl(item.href);if(value)candidates.push(value)}if(typeof item.value==="string"){const value=cleanUsername(item.value);if(value)candidates.push(value)}}
 const unique=[...new Set(candidates)];
 if(unique.length>1)return{username:null,invalid:false,conflict:true};
 if(unique.length===1)return{username:unique[0],invalid:false,conflict:false};
 for(const key of ["username","value","title"]){const value=cleanUsername(entry[key]);if(value)return{username:value,invalid:false,conflict:false}}
 for(const key of ["profile","user","account"]){if(entry[key]&&typeof entry[key]==="object"){const nested=extractRecord(entry[key]);if(nested.username||nested.conflict)return nested}}
 return{username:null,invalid:true,conflict:false}
}
async function inspectZip(file,onProgress){
 if(!window.JSZip)throw new Error("ZIP library did not load. Refresh and try again.");
 if(file.size>MAX_ZIP)throw new Error("This ZIP is larger than 50 MB.");
 const zip=await window.JSZip.loadAsync(file,{createFolders:false,checkCRC32:false}),all=Object.keys(zip.files);
 if(all.length>MAX_FILES)throw new Error("This ZIP contains too many files to inspect safely.");
 const paths=all.filter(name=>!zip.files[name].dir);
 const jf=findListFiles(paths,"followers","json"),jn=findListFiles(paths,"following","json"),hf=findListFiles(paths,"followers","html"),hn=findListFiles(paths,"following","html");
 let format,fp,np;if(jf.length&&jn.length){format="JSON";fp=jf;np=jn}else if(hf.length&&hn.length){format="HTML";fp=hf;np=hn}else throw new Error("Both Followers and Following files were not found. Include every Followers and Following file in the Instagram download.");
 const selectedPaths=[...new Set([...fp,...np])];let declaredExpanded=0,measuredExpanded=0;
 for(const path of selectedPaths){const size=zip.files[path]?._data?.uncompressedSize;if(typeof size==="number"&&Number.isFinite(size)){if(size>MAX_ENTRY)throw new Error("A selected Instagram file exceeds the 25 MB processing limit: "+path);declaredExpanded+=size;if(declaredExpanded>MAX_EXPANDED)throw new Error("The Followers and Following files exceed the 100 MB browser processing limit.")}}
 const readTextEntry=async(entry,path)=>{const text=await entry.async("string"),bytes=new TextEncoder().encode(text).byteLength;if(bytes>MAX_ENTRY)throw new Error("A selected Instagram file exceeds the 25 MB processing limit: "+path);measuredExpanded+=bytes;if(measuredExpanded>MAX_EXPANDED)throw new Error("The selected Instagram files exceed the 100 MB processing limit.");return text};
 const parse=async(files,type)=>{const names=new Set(),stats=[];let sourceRecords=0,unreadable=0,conflicts=0,duplicates=0;
  for(let i=0;i<files.length;i++){const path=files[i],entry=zip.file(path);if(!entry)throw new Error("Could not read ZIP entry: "+path);
   if(format==="JSON"){let parsed;const raw=await readTextEntry(entry,path);try{parsed=JSON.parse(raw.replace(/^\uFEFF/,""))}catch{throw new Error("The Instagram JSON file is invalid: "+path)}
    const rows=rowsForType(parsed,type,path);if(!Array.isArray(rows))throw new Error("Unexpected list format in "+path);sourceRecords+=rows.length;
    for(const row of rows){const found=extractRecord(row);if(found.conflict){conflicts++;continue}if(!found.username){unreadable++;continue}if(names.has(found.username))duplicates++;names.add(found.username)}
    stats.push({file:path,records:rows.length,unique:names.size});
   }else{const html=await readTextEntry(entry,path),found=parseHtmlNames(html,path);sourceRecords+=found.length;for(const name of found){if(names.has(name))duplicates++;names.add(name)}stats.push({file:path,records:found.length,unique:names.size})}
   onProgress(Math.min(45,10+Math.round(((i+1)/(files.length+fp.length+np.length))*35)));
  }
  if(!sourceRecords||!names.size)throw new Error("The "+type+" list is empty or contains no readable usernames.");
  if(unreadable||conflicts)throw new Error("Accuracy check failed for "+type+": "+unreadable+" unreadable record(s), "+conflicts+" conflicting username record(s). No result was produced. Download a fresh Instagram JSON export and try again.");
  return{names:[...names].sort(),sourceRecords,duplicates,files:stats};
 };
 const fdata=await parse(fp,"followers"),ndata=await parse(np,"following"),followers=fdata.names,following=ndata.names;
 if(followers.length+following.length>MAX_RELATIONSHIPS)throw new Error("This export contains more than 100,000 unique relationship entries. Please use a smaller or more recent Instagram export.");
 return{followers,following,format,followerFiles:fp.length,followingFiles:np.length,unreadable:0,conflicts:0,followersSourceRecords:fdata.sourceRecords,followingSourceRecords:ndata.sourceRecords,followersDuplicates:fdata.duplicates,followingDuplicates:ndata.duplicates,fileDetails:{followers:fdata.files,following:ndata.files}};
}
async function createSession(){const client=getClient(),current=await client.auth.getSession();if(current.error)throw current.error;let session=current.data.session;if(!session){const created=await client.auth.signInAnonymously();if(created.error)throw created.error;session=created.data.session}if(!session?.user||!session.access_token)throw new Error("Could not start a secure session. Enable Anonymous Sign-Ins in Supabase.");return{client,session}}
async function fetchAllNames(client,table,runId){
 const pageSize=1000,all=[];
 for(let from=0;;from+=pageSize){
  const result=await client.from(table).select("username").eq("run_id",runId).order("username").range(from,from+pageSize-1);
  if(result.error)throw result.error;
  all.push(...result.data.map(row=>row.username));
  if(result.data.length<pageSize)break;
 }
 // PostgreSQL's locale collation can order punctuation/digits differently from JavaScript.
 // Normalize the combined page results with the same default sort used by ZIP parsing.
 return all.sort();
}
function sameStringArray(a,b){return a.length===b.length&&a.every((value,index)=>value===b[index])}
async function saveAndAnalyze(client,userId,parsed,onProgress){
 const created=await client.from("ghostfollow_runs").insert({user_id:userId,export_format:parsed.format}).select("id").single();
 if(created.error)throw created.error;
 const runId=created.data.id;
 try{
  const saveList=async(table,names,baseProgress)=>{
   for(let offset=0;offset<names.length;offset+=BATCH_SIZE){
    const batch=names.slice(offset,offset+BATCH_SIZE).map(username=>({run_id:runId,username}));
    const inserted=await client.from(table).insert(batch);
    if(inserted.error)throw inserted.error;
    const fraction=names.length?(offset+batch.length)/names.length:1;
    onProgress(baseProgress+Math.round(fraction*12));
   }
  };
  await saveList("ghostfollow_followers",parsed.followers,50);
  await saveList("ghostfollow_following",parsed.following,63);
  const [storedFollowers,storedFollowing]=await Promise.all([
   fetchAllNames(client,"ghostfollow_followers",runId),
   fetchAllNames(client,"ghostfollow_following",runId)
  ]);
  if(!sameStringArray(storedFollowers,parsed.followers)||!sameStringArray(storedFollowing,parsed.following))
   throw new Error("Database verification failed: the separate Followers and Following tables do not exactly match the ZIP data. No result was accepted.");
  onProgress(82);
  const followerSet=new Set(parsed.followers),localNotBack=parsed.following.filter(name=>!followerSet.has(name)).sort();
  const result=await client.rpc("get_ghostfollow_results",{p_run_id:runId});
  if(result.error)throw result.error;
  const data=result.data;
  if(!data||!Array.isArray(data.followers)||!Array.isArray(data.following)||!Array.isArray(data.notFollowingBack))
   throw new Error("PostgreSQL returned an invalid analysis result.");
  const dbFollowers=[...data.followers].sort(),dbFollowing=[...data.following].sort(),dbNotBack=[...data.notFollowingBack].sort();
  if(!sameStringArray(dbFollowers,parsed.followers)||!sameStringArray(dbFollowing,parsed.following)||!sameStringArray(dbNotBack,localNotBack))
   throw new Error("Independent accuracy check failed: PostgreSQL results differ from the ZIP comparison. No result was accepted.");
  if(Number(data.followersCount)!==parsed.followers.length||Number(data.followingCount)!==parsed.following.length||Number(data.notFollowingBackCount)!==localNotBack.length)
   throw new Error("PostgreSQL count verification failed. No result was accepted.");
  onProgress(95);
  return{runId,data,verification:{storedRows:storedFollowers.length+storedFollowing.length,followers:storedFollowers.length,following:storedFollowing.length,notFollowingBack:localNotBack.length,verified:true}};
 }catch(error){
  await client.from("ghostfollow_runs").delete().eq("id",runId);
  throw error;
 }
}
function resetResults(){followersList=[];followingList=[];notFollowingBack=[];activeList="notBack";document.querySelectorAll(".list-tab").forEach(tab=>{const on=tab.dataset.list==="notBack";tab.classList.toggle("active",on);tab.setAttribute("aria-selected",String(on))});$("results").classList.add("hidden");document.querySelector(".app").classList.remove("has-results");document.body.classList.remove("analysis-expanded");$("search").value="";["followersCount","followingCount","notBackCount"].forEach(id=>setText(id,"0"));$("userList").replaceChildren();visibleRows=100;currentRunId=null}
function updateButton(){analyze.disabled=!(selectedFile&&$("consent").checked)}
function setFile(file){selectedFile=null;setText("fileName","");setText("error","");resetResults();updateButton();if(!file)return;if(!/\.zip$/i.test(file.name)){setText("error","Please choose the original ZIP file downloaded from Instagram.");input.value="";return}if(!file.size){setText("error","This ZIP file is empty. Please choose another file.");input.value="";return}if(file.size>MAX_ZIP){setText("error","This ZIP is larger than 50 MB. Please choose a smaller Instagram export.");input.value="";return}selectedFile=file;setText("fileName","✓ "+file.name);updateButton()}
input.addEventListener("change",e=>setFile(e.target.files[0]));["dragenter","dragover"].forEach(type=>drop.addEventListener(type,e=>{e.preventDefault();drop.classList.add("over")}));["dragleave","drop"].forEach(type=>drop.addEventListener(type,e=>{e.preventDefault();drop.classList.remove("over")}));drop.addEventListener("drop",e=>setFile(e.dataTransfer.files[0]));$("consent").addEventListener("change",updateButton);
function renderList(){const source=activeList==="followers"?followersList:activeList==="following"?followingList:notFollowingBack,query=$("search").value.trim().toLowerCase(),shown=source.filter(name=>name.includes(query)),root=$("userList");root.replaceChildren();if(!shown.length){const empty=document.createElement("div");empty.className="empty";empty.textContent=query?"No username matches that search.":activeList==="notBack"?"Everyone in your Following list appears in your Followers list.": "No usernames found in this list.";root.append(empty);return}const fragment=document.createDocumentFragment();shown.slice(0,visibleRows).forEach(name=>{const row=document.createElement("div");row.className="user";const link=document.createElement("a");link.href="https://www.instagram.com/"+encodeURIComponent(name)+"/";link.target="_blank";link.rel="noopener noreferrer";link.textContent="@"+name;const label=document.createElement("span");label.className="tag";label.textContent=activeList==="notBack"?"Not in your Followers ZIP list":activeList==="followers"?"Follows you":"You follow";row.append(link,label);fragment.append(row)});root.append(fragment);if(shown.length>visibleRows){const more=document.createElement("button");more.type="button";more.className="secondary load-more";more.textContent="Show more ("+(shown.length-visibleRows)+" remaining)";more.addEventListener("click",()=>{visibleRows+=100;renderList()});root.append(more)}}
function downloadFile(filename,content,type){const url=URL.createObjectURL(new Blob(["\uFEFF",content],{type})),anchor=document.createElement("a");anchor.href=url;anchor.download=filename;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]))}
analyze.addEventListener("click",async()=>{if(!selectedFile||!$("consent").checked)return;analyze.disabled=true;analyze.textContent="Extracting ZIP in browser…";setText("error","");$("results").classList.add("hidden");const loading=$("loadingPanel");loading.classList.remove("hidden");const progress=$("progressBar"),progressText=$("progressText"),progressPercent=$("progressPercent");const stage=(label,value)=>{progressText.textContent=label;progress.value=value;progressPercent.textContent=value+"%"};let runId=null,client=null;try{stage("Starting private browser session",3);const auth=await createSession();client=auth.client;stage("Extracting ZIP locally in this browser",8);const parsed=await inspectZip(selectedFile,value=>stage("Extracting and reading "+parsedSafePercent(value),value));stage("Saving temporary usernames to Supabase",48);const saved=await saveAndAnalyze(client,auth.session.user.id,parsed,value=>stage("Sending relationship rows to Supabase",value));runId=saved.runId;currentRunId=runId;currentClient=client;const data=saved.data;followersList=data.followers;followingList=data.following;notFollowingBack=data.notFollowingBack;setText("followersCount",Number(data.followersCount).toLocaleString());setText("followingCount",Number(data.followingCount).toLocaleString());setText("notBackCount",Number(data.notFollowingBackCount).toLocaleString());document.querySelectorAll(".list-tab").forEach(tab=>{const on=tab.dataset.list==="notBack";tab.classList.toggle("active",on);tab.setAttribute("aria-selected",String(on))});activeList="notBack";let detail=$("analysisDetails");if(!detail){detail=document.createElement("p");detail.id="analysisDetails";detail.className="hint";$("results").append(detail)}detail.textContent=(parsed.format==="JSON"?"ACCURACY CHECK PASSED ✓ ":"DATABASE CHECK PASSED ✓ ")+(parsed.format==="HTML"?"HTML exports provide fewer source-integrity checks; use JSON for the strongest validation. ":"")+"ZIP: "+parsed.followerFiles+" Followers file(s), "+parsed.followingFiles+" Following file(s). Source records: "+parsed.followersSourceRecords+" followers / "+parsed.followingSourceRecords+" following. Unique usernames saved and verified in DB: "+saved.verification.followers+" followers / "+saved.verification.following+" following. Independent comparison confirms "+saved.verification.notFollowingBack+" not-following-back accounts. Duplicate entries ignored: "+(parsed.followersDuplicates+parsed.followingDuplicates)+". Temporary rows expire within 24 hours. Results reflect the ZIP export date, not live Instagram status.";setText("historyStatus","Database rows and PostgreSQL output passed exact comparison checks against the browser-parsed ZIP. This verifies processing consistency, not live Instagram status; follow relationships may change after the export was created.");$("results").classList.remove("hidden");document.querySelector(".app").classList.add("has-results");document.body.classList.add("analysis-expanded");visibleRows=100;renderList();stage("PostgreSQL analysis complete",100)}catch(error){if(runId&&client)await client.from("ghostfollow_runs").delete().eq("id",runId);setText("error",error?.message||"Something went wrong while analyzing this ZIP.")}finally{loading.classList.add("hidden");updateButton();analyze.textContent="Find who doesn’t follow me back";if(!$("results").classList.contains("hidden"))$("results").scrollIntoView({behavior:"smooth",block:"start"})}});
function parsedSafePercent(value){return "ZIP ("+value+"%)"}
$("search").addEventListener("input",()=>{visibleRows=100;renderList()});document.querySelectorAll(".list-tab").forEach(tab=>tab.addEventListener("click",()=>{activeList=tab.dataset.list;document.querySelectorAll(".list-tab").forEach(item=>{const on=item===tab;item.classList.toggle("active",on);item.setAttribute("aria-selected",String(on))});visibleRows=100;$("search").value="";renderList()}));
const pdfButton=$("downloadPdf");
if(pdfButton)pdfButton.addEventListener("click",()=>{
 const JsPDF=window.jspdf?.jsPDF;
 if(!JsPDF){setText("error","PDF generator did not load. Refresh the page and try again.");return}
 const doc=new JsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
 const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight(),m=17,bottom=H-19;
 const date=new Intl.DateTimeFormat("en",{year:"numeric",month:"long",day:"numeric"}).format(new Date());
 const counts=[["FOLLOWERS",Number($("followersCount").textContent.replace(/,/g,""))||followersList.length],["FOLLOWING",Number($("followingCount").textContent.replace(/,/g,""))||followingList.length],["NOT FOLLOWING BACK",notFollowingBack.length]];
 const watermark=()=>{doc.setTextColor(243,239,246);doc.setFont("helvetica","bold");doc.setFontSize(29);doc.text("GHOSTFOLLOW  •  bprabod",W/2,H/2,{align:"center",angle:32})};
 const frame=n=>{
  watermark();doc.setFillColor(19,16,29);doc.rect(0,0,W,43,"F");
  doc.setFillColor(247,119,55);doc.rect(0,42,W/3,1.5,"F");doc.setFillColor(225,48,108);doc.rect(W/3,42,W/3,1.5,"F");doc.setFillColor(131,58,180);doc.rect(2*W/3,42,W/3,1.5,"F");
  doc.setTextColor(255,255,255);doc.setFont("helvetica","bold");doc.setFontSize(22);doc.text("GhostFollow",m,19);
  doc.setTextColor(255,191,215);doc.setFontSize(8);doc.text("INSTAGRAM FOLLOW REPORT",m,27);
  doc.setTextColor(220,211,229);doc.setFont("helvetica","normal");doc.setFontSize(8);doc.text("Generated "+date,W-m,19,{align:"right"});doc.text("Developed by bprabod",W-m,27,{align:"right"});
  doc.setDrawColor(225,218,232);doc.line(m,H-13,W-m,H-13);doc.setTextColor(125,116,136);doc.setFontSize(8);doc.text("GhostFollow  •  Private ZIP comparison report",m,H-8);doc.text("Page "+n,W-m,H-8,{align:"right"});
 };
 let page=1;frame(page);let y=56;
 doc.setTextColor(35,29,43);doc.setFont("helvetica","bold");doc.setFontSize(17);doc.text("Your relationship overview",m,y);
 doc.setTextColor(112,103,121);doc.setFont("helvetica","normal");doc.setFontSize(9);doc.text("A comparison of the Followers and Following lists in your Instagram ZIP.",m,y+6);
 const gap=4,cw=(W-2*m-2*gap)/3,cy=y+13;
 counts.forEach((v,i)=>{const x=m+i*(cw+gap);doc.setFillColor(247,244,250);doc.setDrawColor(230,223,236);doc.roundedRect(x,cy,cw,25,3,3,"FD");doc.setTextColor(118,106,130);doc.setFont("helvetica","bold");doc.setFontSize(6.5);doc.text(v[0],x+4,cy+7);doc.setTextColor(42,32,51);doc.setFontSize(17);doc.text(Number(v[1]).toLocaleString("en"),x+4,cy+19)});
 y=cy+38;doc.setTextColor(35,29,43);doc.setFont("helvetica","bold");doc.setFontSize(12);doc.text("Not following back",m,y);doc.setTextColor(225,48,108);doc.setFontSize(9);doc.text(notFollowingBack.length.toLocaleString("en")+" accounts",W-m,y,{align:"right"});y+=7;
 doc.setTextColor(105,97,114);doc.setFont("helvetica","normal");doc.setFontSize(8.2);
 const note="These accounts appear in your Following ZIP list but not in your Followers ZIP list. This does not prove they unfollowed you and does not show historical unfollow events.";
 const noteLines=doc.splitTextToSize(note,W-2*m);doc.text(noteLines,m,y);y+=noteLines.length*4+7;doc.setDrawColor(231,224,236);doc.line(m,y,W-m,y);y+=7;
 if(!notFollowingBack.length){doc.setTextColor(100,91,109);doc.setFontSize(9);doc.text("Everyone in your Following list appears in your Followers list.",m,y)}
 else{
  const listHeader=()=>{doc.setTextColor(55,46,65);doc.setFont("helvetica","bold");doc.setFontSize(9);doc.text("USERNAME",m,y);doc.text("INSTAGRAM",W-m,y,{align:"right"});y+=5;doc.setDrawColor(224,219,229);doc.setLineWidth(.22);doc.line(m,y,W-m,y);y+=2;doc.setFont("helvetica","normal");doc.setFontSize(8.5)};
  listHeader();
  for(let i=0;i<notFollowingBack.length;i++){
   if(y>bottom-4){page++;doc.addPage();frame(page);y=55;listHeader()}
   const name=String(notFollowingBack[i]);doc.setTextColor(48,40,57);doc.text("@"+name,m,y);doc.setTextColor(131,58,180);doc.text("instagram.com/"+name,W-m,y,{align:"right"});y+=6;
   if(i<notFollowingBack.length-1){doc.setDrawColor(239,235,242);doc.setLineWidth(.15);doc.line(m,y-2,W-m,y-2)}
  }
 }
 doc.save("ghostfollow-report.pdf");
});
$("clear").addEventListener("click",async()=>{if(currentRunId&&currentClient){const deleted=await currentClient.from("ghostfollow_runs").delete().eq("id",currentRunId);if(deleted.error)setText("historyStatus","Could not delete temporary database rows now; automatic expiry cleanup remains scheduled.")}currentRunId=null;currentClient=null;selectedFile=null;input.value="";setText("fileName","");$("consent").checked=false;setText("error","");resetResults();updateButton();window.scrollTo({top:0,behavior:"smooth"})});setText("year",new Date().getFullYear());
})();