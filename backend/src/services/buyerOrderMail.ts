import { prisma } from "../lib/prisma";
import { mode } from "./mode";
const env=process.env;
export function buyerMailEnabled(test:boolean) {
  return Boolean(env.RESEND_API_KEY && env.ORDER_MAIL_FROM &&
    (test ? env.ORDER_MAIL_TEST_TO : mode()==="live"));
}
async function drain(){
  if(!env.RESEND_API_KEY||!env.ORDER_MAIL_FROM)return;
  const jobs=await prisma.buyerOrderMail.findMany({where:{status:"queued",nextAt:{lte:new Date()}},take:15,orderBy:{createdAt:"asc"}});
  for(const job of jobs){
    const attempts=job.attempts+1;
    const claimed=await prisma.buyerOrderMail.updateMany({where:{id:job.id,status:"queued",attempts:job.attempts,nextAt:{lte:new Date()}},data:{attempts,nextAt:new Date(Date.now()+120000)}});
    if(!claimed.count)continue;
    const where={id:job.id,attempts};
    try{
      const order=await prisma.order.findUnique({where:{id:job.orderId},select:{
        sandbox:true,live:true,paymentStatus:true,buyer:{select:{email:true}},
        vendorFulfillments:{where:{vendorId:job.sellerId},select:{readyAt:true,verifiedAt:true}},
        vendorPickupSelections:{where:{vendorId:job.sellerId},select:{label:true,detail:true}},
        items:{where:{vendorId:job.sellerId},select:{status:true,vendor:{select:{phone:true,name:true,vendorProfile:{select:{businessName:true}}}}}}
      }});
      const ready=job.event==="ready";
      const record=order?.vendorFulfillments[0];
      const seller=order?.items[0]?.vendor;
      if(!order||!seller||!record||record.verifiedAt||!buyerMailEnabled(order.sandbox)||
        (!order.sandbox&&!order.live)||order.paymentStatus!=="paid"||
        !order.items.every(i=>i.status==="confirmed")||ready!==Boolean(record.readyAt)||
        Date.now()-job.createdAt.getTime()>23*3600000){
        await prisma.buyerOrderMail.update({where,data:{status:"skipped"}});continue;
      }
      const base=new URL(env.BUYER_MAIL_ORIGIN||env.ADMIN_INVITE_ORIGIN||env.ORDER_MAIL_SITE||"");
      if(base.protocol!=="https:"||base.username||base.password)throw Error();
      const pickup=order.vendorPickupSelections[0];
      const shop=(seller.vendorProfile?.businessName||seller.name).replace(/[\r\n]/g," ");
      const subject=(order.sandbox?"[TEST – no delivery] ":"")+"CampusMart · Order #"+job.orderId.slice(-8).toUpperCase()+(ready?" ready for pickup":" confirmed");
      const text=[subject,ready?shop+" has your order ready.":shop+" confirmed your order. We’ll email you when it’s ready.",
        ready&&pickup&&"Pickup: "+[pickup.label,pickup.detail].filter(Boolean).join(" · "),
        ready&&!order.sandbox&&seller.phone&&"Call your seller: "+seller.phone,
        ready&&"Only give your handover code to the seller when you receive your items.",
        base.origin+"/buyer/orders"].filter(Boolean).join("\n\n");
      const response=await fetch("https://api.resend.com/emails",{method:"POST",signal:AbortSignal.timeout(10000),
        headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"buyer/"+job.id},
        body:JSON.stringify({from:env.ORDER_MAIL_FROM,to:[order.sandbox?env.ORDER_MAIL_TEST_TO:order.buyer.email],subject,text})});
      if(!response.ok||!(await response.json()).id)throw Error();
      await prisma.buyerOrderMail.update({where,data:{status:"accepted"}});
    }catch{
      await prisma.buyerOrderMail.update({where,data:{status:attempts>=6?"failed":"queued",nextAt:new Date(Date.now()+60000*2**attempts)}});
    }
  }
}
export const sendBuyerMail=()=>drain().catch(()=>console.error("Buyer order mail queue unavailable"));
