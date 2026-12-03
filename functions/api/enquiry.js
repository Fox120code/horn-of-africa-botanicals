// Cloudflare Pages Function: POST /api/enquiry
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const emailValid=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)&&value.length<=254;
const allowedInterests=new Set(['Raw frankincense resin','Wholesale & distribution partnership','Industry collaboration','General enquiry']);

export async function onRequestPost({request,env}){
 try{
  const origin=request.headers.get('Origin');
  if(origin&&new URL(origin).origin!==new URL(request.url).origin)return json({ok:false,error:'Invalid request origin.'},403);

  const len=Number(request.headers.get('content-length')||0);
  if(len>16000)return json({ok:false,error:'Message too large.'},413);

  const data=await request.formData();

  if(clean(data.get('website'),200))return json({ok:true}); // Honeypot for automated submissions

  // Cloudflare Turnstile server-side verification
  if(!env.TURNSTILE_SECRET_KEY){
   return json({ok:false,error:'The security verification service is unavailable. Please contact us by email.'},503);
  }

  const token=data.get('cf-turnstile-response');

  if(typeof token!=='string'||!token.trim()||token.length>2048){
   return json({ok:false,error:'Please complete the security verification.'},400);
  }

  const verificationData=new URLSearchParams();
  verificationData.set('secret',env.TURNSTILE_SECRET_KEY);
  verificationData.set('response',token);

  const ip=request.headers.get('CF-Connecting-IP');
  if(ip)verificationData.set('remoteip',ip);

  const verificationResponse=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
   method:'POST',
   body:verificationData
  });

  if(!verificationResponse.ok){
   return json({ok:false,error:'Security verification is temporarily unavailable. Please try again.'},503);
  }

  const verification=await verificationResponse.json();

  if(!verification.success||
     verification.hostname!=='cornuafricaebotanicals.com'||
     verification.action!=='enquiry'){
   return json({ok:false,error:'Security verification failed. Please try again.'},403);
  }

  const name=clean(data.get('name'),120),company=clean(data.get('company'),150),email=clean(data.get('email'),254),interest=clean(data.get('interest'),80),destination=clean(data.get('destination'),100),quantity=clean(data.get('quantity'),100),message=clean(data.get('message'),3000);

  if(!name||!emailValid(email)||!message||!allowedInterests.has(interest))return json({ok:false,error:'Please enter your name, a valid email address, an enquiry type and a message.'},400);

  if(!env.RESEND_API_KEY||!env.ENQUIRY_FROM_EMAIL)return json({ok:false,error:'The enquiry service is not configured yet. Please contact us by email.'},503);

  const plain=`New website enquiry — Cornu Africae Botanicals\n\nName: ${name}\nCompany: ${company||'Not provided'}\nEmail: ${email}\nInterest: ${interest}\nDestination country: ${destination||'Not provided'}\nEstimated quantity: ${quantity||'Not provided'}\n\nMessage:\n${message}`;

  const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{'Authorization':`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.ENQUIRY_FROM_EMAIL,to:['info@cornuafricaebotanicals.com'],reply_to:email,subject:`Website enquiry: ${interest}`,text:plain})});

  if(!result.ok){console.error('Email delivery provider returned status',result.status);return json({ok:false,error:'We could not send your enquiry right now. Please try again or email us directly.'},502);}

  return json({ok:true});

 }catch(error){console.error('Enquiry handler error',String(error));return json({ok:false,error:'Something went wrong. Please try again or email us directly.'},500);}
}

export function onRequestGet(){return json({ok:false,error:'Method not allowed.'},405)}
