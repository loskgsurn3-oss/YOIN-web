export default async function local(action,args,user){
 await refreshSession();
 if(cloudSession?.user?.id!==user)throw Error('account');
 const res=await fetch('/weread-sync',{method:'POST',redirect:'error',cache:'no-store',
  headers:{Authorization:'Bearer '+cloudSession.access_token,'Content-Type':'application/json'},
  body:JSON.stringify({action,args,user})});
 if(!res.ok)throw Error('unavailable');
 return res.json();
}
local.personal=true;
