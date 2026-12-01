import type { Prisma } from "@prisma/client";
import type { InvoiceBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { toInvoiceItemCreate } from "../utils/lineitems.js";
import { invoiceRepository } from "../repositories/invoice.repository.js";
const prefix=(id:number)=>`INV-${id}-`;
export const invoiceService={
 async create(userId:number,organizationId:number,body:InvoiceBody | undefined){
  const lineItems = body?.items ?? body?.invoice;
  if(!body||!body.clientName||!body.address||!Array.isArray(lineItems)||!lineItems.length)throw new ApiError(400,"Customer, address and invoice items are required.");
  const quotationId=body.quotationId?Number(body.quotationId):undefined;
  const q=quotationId?await invoiceRepository.findQuotation(quotationId,organizationId):null;
  if(quotationId&&!q)throw new ApiError(404,"Quotation not found.");
  const number=Date.now();
  const data:Prisma.InvoiceCreateInput={organization:{connect:{id:organizationId}},createdBy:{connect:{id:userId}},invoiceNo:`${prefix(organizationId)}${number}`,quotation:q?{connect:{id:q.id}}:undefined,
   issueDate:new Date(),customerNameSnapshot:q?.customerNameSnapshot||body.clientName,customerEmailSnapshot:q?.customerEmailSnapshot,customerPhoneSnapshot:q?.customerPhoneSnapshot,
   billingAddressSnapshot:q?.billingAddressSnapshot||body.address,projectNameSnapshot:q?.projectNameSnapshot,siteAddressSnapshot:q?.siteAddressSnapshot||body.address,notes:q?.notes,termsSnapshot:q?.termsSnapshot,
   subtotal:Number(body.subtotal)||0,taxRate:Number(body.taxRate)||0,discountAmount:Number(body.discount)||0,taxAmount:Number(body.taxAmount)||0,total:Number(body.grandTotal)||0,
   items:{create:lineItems.map(toInvoiceItemCreate)}};
  return invoiceRepository.create(data);
 },
 list(organizationId:number){return invoiceRepository.findAll(organizationId);},
 async get(id:number,organizationId:number){const row=await invoiceRepository.findById(id,organizationId);if(!row)throw new ApiError(404,"Invoice not found");return row;},
 async update(id:number,organizationId:number,body:InvoiceBody | undefined){
  const lineItems = body?.items ?? body?.invoice;
  if(!body||!Array.isArray(lineItems)||!lineItems.length)throw new ApiError(400,"At least one invoice item is required. Send line items in 'items'.");
  if(!(await invoiceRepository.findOwned(id,organizationId)))throw new ApiError(404,"Invoice not found.");
  const q=body.quotationId?await invoiceRepository.findQuotation(Number(body.quotationId),organizationId):null;
  if(body.quotationId&&!q)throw new ApiError(404,"Quotation not found.");
  const row=await invoiceRepository.update(id,organizationId,{customerNameSnapshot:body.clientName,billingAddressSnapshot:body.address,quotationId:q?.id??null,subtotal:Number(body.subtotal)||0,taxRate:Number(body.taxRate)||0,discountAmount:Number(body.discount)||0,taxAmount:Number(body.taxAmount)||0,total:Number(body.grandTotal)||0},lineItems.map((x,i)=>({...toInvoiceItemCreate(x,i),unitId:Number(x.unitId)})));
  if(!row)throw new ApiError(404,"Invoice not found.");return row;
 },
 async delete(id:number,organizationId:number){if(!(await invoiceRepository.findOwned(id,organizationId)))throw new ApiError(404,"Invoice not found.");await invoiceRepository.delete(id,organizationId);}
};
