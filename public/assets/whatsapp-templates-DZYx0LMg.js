const s="https://maps.app.goo.gl/boUHFrmjBcsLkwms9",b="+91 7892881086",u="+91 7892881086";function h(t){const n=t.customerId||"AN-Pending",e=t.customerName||"Customer",o=t.mobileNumber||"",i=t.serviceName||"Online Service";return`Your Customer Reference

${n}

Applicant: ${e}

Mobile Number: ${o}

Service: ${i}

Status: ● Application Accepted

Your application enquiry has been reviewed and accepted by Airnet Computers (Md Amjad Ali). Our team will contact you on ${o} to confirm the required documents and proceed with your application.

Thank you for choosing Airnet Computers!
${s}`}function I(t){const n=t.customerId||"AN-Pending",e=t.customerName||"Customer",o=t.mobileNumber||"",i=t.serviceName||"Online Service";return`Your Customer Reference

${n}

Applicant: ${e}

Mobile Number: ${o}

Service: ${i}

Status: ● Application Rejected

We regret to inform you that your application enquiry has been rejected by Airnet Computers (Md Amjad Ali).

For further clarification, please contact our office at ${u}.

Thank you for your understanding.
${s}`}function g(t){const n=t.customerId||"AN-Pending",e=t.customerName||"Customer",o=t.mobileNumber||"",i=t.serviceName||"Online Service";return`Your Customer Reference

${n}

Applicant: ${e}

Mobile Number: ${o}

Service: ${i}

Status: ● Application On Hold

Your application enquiry is currently on hold. Airnet Computers (Md Amjad Ali) will contact you on ${o} if additional information or documents are required.

For assistance, contact ${u}.

Thank you for choosing Airnet Computers!
${s}`}function y(t,n,e){const o=t.customerId||"AN-Pending",i=t.customerName||"Customer",c=t.mobileNumber||"",r=t.serviceName||"Online Service";return`Your Customer Reference

${o}

Applicant: ${i}

Mobile Number: ${c}

Service: ${r}

Status: ● Application Under Process

Your application is currently under process by Airnet Computers (Md Amjad Ali). Our team is actively working on your request.

For in-person updates or document submission:
📍 Airnet Computers, Haralayya Chowk, Basavakalyan
🗺️ Google Maps: ${s}
📞 Helpline: ${u}

Thank you for choosing Airnet Computers!
${s}`}function C(t,n){const e=t.replace(/\D/g,"").slice(-10);if(!e){alert("Customer mobile number is missing or invalid.");return}const o=`https://wa.me/91${e}?text=${encodeURIComponent(n)}`;window.open(o,"_blank")}function $(t){const n=(t||[]).filter(e=>e&&e.isActive!==!1&&e.documentName?.trim());return n.length===0?"":n.map((e,o)=>{const i=(e.documentIcon||"📄").trim(),c=e.documentName.trim();let r="";return e.conditionalTag==="If Applicable"?r=" — ⚪ If Applicable":e.conditionalTag==="If Available"?r=" — ⚪ If Available":e.requirementType==="Conditional"?r=` — ⚪ ${e.documentDescription?.trim()||"If Applicable"}`:e.requirementType==="Optional"?r=e.documentDescription?.trim()?` — ⚪ Optional (${e.documentDescription.trim()})`:" — ⚪ Optional":e.requirementType==="Mandatory"?r=e.documentDescription?.trim()?` (${e.documentDescription.trim()})`:"":e.documentDescription?.trim()&&(r=` (${e.documentDescription.trim()})`),`${o+1}. ${i} ${c}${r}`}).join(`
`)}function T({customerId:t,customerName:n,serviceName:e,applicationDate:o,checklistServiceName:i,items:c,includeConfirmation:r,includeChecklist:l}){if(!r&&!l)return"";const p=t||"AN-Pending",m=n||"Customer",d=i||e||"Online Service",N=o||"-",a=[];r&&a.push(`🎉 *AIRNET COMPUTERS – APPLICATION CONFIRMATION*

Dear *${m}*,

Your application has been successfully accepted! ✅

📋 *APPLICATION DETAILS*

🆔 Customer ID: ${p}
👤 Customer Name: ${m}
📝 Applied Service: ${e||d}
📅 Application Date: ${N}
📌 Application Status: Accepted`);const A=$(c);if(l&&A){const f=r?"":`🆔 Customer ID: ${p}
👤 Customer Name: ${m}

`;a.push(`${f}📂 *DOCUMENTS REQUIRED*

Please arrange the following documents for your *${d}* application:

${A}`)}return a.push(`📢 *IMPORTANT INSTRUCTIONS*

• Please arrange the applicable documents.
• Ensure that the information and documents are clear and readable.
• Contact AIRNET COMPUTERS if you need assistance.
• The final document requirements may depend on the applicable government department and your individual case.

📍 *AIRNET COMPUTERS*
Haralayya Chowk, Basavakalyan

📍 Google Maps:
${s}

📞 Helpline: ${u}

Thank you for choosing AIRNET COMPUTERS! 🙏

*Your Trusted Digital Service Partner.*`),a.join(`

`)}export{b as A,g as a,T as b,I as c,h as d,y as g,C as o};
