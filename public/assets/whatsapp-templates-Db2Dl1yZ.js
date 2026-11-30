const s="https://maps.app.goo.gl/boUHFrmjBcsLkwms9",a="+91 7892881086",c="+91 7892881086";function m(e){const r=e.customerId||"AN-Pending",t=e.customerName||"Customer",o=e.mobileNumber||"",n=e.serviceName||"Online Service";return`Your Customer Reference

${r}

Applicant: ${t}

Mobile Number: ${o}

Service: ${n}

Status: ● Application Accepted

Your application enquiry has been reviewed and accepted by Airnet Computers (Md Amjad Ali). Our team will contact you on ${o} to confirm the required documents and proceed with your application.

Thank you for choosing Airnet Computers!
${s}`}function l(e){const r=e.customerId||"AN-Pending",t=e.customerName||"Customer",o=e.mobileNumber||"",n=e.serviceName||"Online Service";return`Your Customer Reference

${r}

Applicant: ${t}

Mobile Number: ${o}

Service: ${n}

Status: ● Application Rejected

We regret to inform you that your application enquiry has been rejected by Airnet Computers (Md Amjad Ali).

For further clarification, please contact our office at ${c}.

Thank you for your understanding.
${s}`}function d(e){const r=e.customerId||"AN-Pending",t=e.customerName||"Customer",o=e.mobileNumber||"",n=e.serviceName||"Online Service";return`Your Customer Reference

${r}

Applicant: ${t}

Mobile Number: ${o}

Service: ${n}

Status: ● Application On Hold

Your application enquiry is currently on hold. Airnet Computers (Md Amjad Ali) will contact you on ${o} if additional information or documents are required.

For assistance, contact ${c}.

Thank you for choosing Airnet Computers!
${s}`}function A(e,r,t){const o=e.customerId||"AN-Pending",n=e.customerName||"Customer",i=e.mobileNumber||"",u=e.serviceName||"Online Service";return`Your Customer Reference

${o}

Applicant: ${n}

Mobile Number: ${i}

Service: ${u}

Status: ● Application Under Process

Your application is currently under process by Airnet Computers (Md Amjad Ali). Our team is actively working on your request.

For in-person updates or document submission:
📍 Airnet Computers, Haralayya Chowk, Basavakalyan
🗺️ Google Maps: ${s}
📞 Helpline: ${c}

Thank you for choosing Airnet Computers!
${s}`}function p(e,r){const t=e.replace(/\D/g,"").slice(-10);if(!t){alert("Customer mobile number is missing or invalid.");return}const o=`https://wa.me/91${t}?text=${encodeURIComponent(r)}`;window.open(o,"_blank")}export{a as A,d as a,l as b,m as c,A as g,p as o};
