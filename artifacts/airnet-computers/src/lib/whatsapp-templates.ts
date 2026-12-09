export interface NotificationApplication {
  customerId: string;
  customerName: string;
  mobileNumber: string;
  serviceName: string;
  enquiryId?: number;
  taskId?: number;
  serviceId?: string | null;
  applicationDate?: string;
}

export interface ChecklistDocumentItem {
  id?: number;
  documentName: string;
  documentIcon: string;
  documentDescription?: string | null;
  requirementType: "Generally Required" | "Mandatory" | "Conditional" | "Optional" | string;
  conditionalTag?: "If Applicable" | "If Available" | string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export const AIRNET_MAPS_URL = "https://maps.app.goo.gl/boUHFrmjBcsLkwms9";
export const AIRNET_WHATSAPP_BUSINESS_NUMBER = "+91 7892881086";
export const AIRNET_HELPLINE_DISPLAY = "+91 7892881086";

/**
 * Template A: When Admin Accepts an Application
 */
export function getAcceptedWhatsAppMessage(app: NotificationApplication): string {
  const customerId = app.customerId || "AN-Pending";
  const customerName = app.customerName || "Customer";
  const mobileNumber = app.mobileNumber || "";
  const serviceName = app.serviceName || "Online Service";

  return `Your Customer Reference

${customerId}

Applicant: ${customerName}

Mobile Number: ${mobileNumber}

Service: ${serviceName}

Status: ● Application Accepted

Your application enquiry has been reviewed and accepted by Airnet Computers (Md Amjad Ali). Our team will contact you on ${mobileNumber} to confirm the required documents and proceed with your application.

Thank you for choosing Airnet Computers!
${AIRNET_MAPS_URL}`;
}

/**
 * Template B: When Admin Rejects an Application
 */
export function getRejectedWhatsAppMessage(app: NotificationApplication): string {
  const customerId = app.customerId || "AN-Pending";
  const customerName = app.customerName || "Customer";
  const mobileNumber = app.mobileNumber || "";
  const serviceName = app.serviceName || "Online Service";

  return `Your Customer Reference

${customerId}

Applicant: ${customerName}

Mobile Number: ${mobileNumber}

Service: ${serviceName}

Status: ● Application Rejected

We regret to inform you that your application enquiry has been rejected by Airnet Computers (Md Amjad Ali).

For further clarification, please contact our office at ${AIRNET_HELPLINE_DISPLAY}.

Thank you for your understanding.
${AIRNET_MAPS_URL}`;
}

/**
 * Template C: When Admin Places an Application on Hold
 */
export function getOnHoldWhatsAppMessage(app: NotificationApplication): string {
  const customerId = app.customerId || "AN-Pending";
  const customerName = app.customerName || "Customer";
  const mobileNumber = app.mobileNumber || "";
  const serviceName = app.serviceName || "Online Service";

  return `Your Customer Reference

${customerId}

Applicant: ${customerName}

Mobile Number: ${mobileNumber}

Service: ${serviceName}

Status: ● Application On Hold

Your application enquiry is currently on hold. Airnet Computers (Md Amjad Ali) will contact you on ${mobileNumber} if additional information or documents are required.

For assistance, contact ${AIRNET_HELPLINE_DISPLAY}.

Thank you for choosing Airnet Computers!
${AIRNET_MAPS_URL}`;
}

/**
 * Template D: When Application Status is Under Process / In Progress
 */
export function getInProcessWhatsAppMessage(app: NotificationApplication, currentStep?: string, progressPercent?: number): string {
  const customerId = app.customerId || "AN-Pending";
  const customerName = app.customerName || "Customer";
  const mobileNumber = app.mobileNumber || "";
  const serviceName = app.serviceName || "Online Service";

  return `Your Customer Reference

${customerId}

Applicant: ${customerName}

Mobile Number: ${mobileNumber}

Service: ${serviceName}

Status: ● Application Under Process${currentStep ? `\nCurrent Step: ${currentStep}` : ""}${progressPercent !== undefined ? `\nProgress: ${progressPercent}%` : ""}

Your application is currently under process by Airnet Computers (Md Amjad Ali). Our team is actively working on your request.

For in-person updates or document submission:
📍 Airnet Computers, Haralayya Chowk, Basavakalyan
🗺️ Google Maps: ${AIRNET_MAPS_URL}
📞 Helpline: ${AIRNET_HELPLINE_DISPLAY}

Thank you for choosing Airnet Computers!
${AIRNET_MAPS_URL}`;
}

/**
 * Helper to open WhatsApp Web/App addressed to the customer
 */
export function openWhatsAppChat(customerMobile: string, messageText: string): void {
  const cleanPhone = customerMobile.replace(/\D/g, "").slice(-10);
  if (!cleanPhone) {
    alert("Customer mobile number is missing or invalid.");
    return;
  }
  const url = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(messageText)}`;
  window.open(url, "_blank");
}

/**
 * Formats checklist document items into numbered icon lines while preserving conditional tags.
 */
export function formatDocumentChecklistLines(items: ChecklistDocumentItem[]): string {
  const activeItems = (items || []).filter((item) => item && item.isActive !== false && item.documentName?.trim());
  if (activeItems.length === 0) return "";

  return activeItems
    .map((item, idx) => {
      const icon = (item.documentIcon || "📄").trim();
      const name = item.documentName.trim();
      let suffix = "";

      if (item.conditionalTag === "If Applicable") {
        suffix = " — ⚪ If Applicable";
      } else if (item.conditionalTag === "If Available") {
        suffix = " — ⚪ If Available";
      } else if (item.requirementType === "Conditional") {
        suffix = ` — ⚪ ${item.documentDescription?.trim() || "If Applicable"}`;
      } else if (item.requirementType === "Optional") {
        suffix = item.documentDescription?.trim()
          ? ` — ⚪ Optional (${item.documentDescription.trim()})`
          : " — ⚪ Optional";
      } else if (item.requirementType === "Mandatory") {
        suffix = item.documentDescription?.trim() ? ` (${item.documentDescription.trim()})` : "";
      } else if (item.documentDescription?.trim()) {
        suffix = ` (${item.documentDescription.trim()})`;
      }

      return `${idx + 1}. ${icon} ${name}${suffix}`;
    })
    .join("\n");
}

/**
 * Dynamic WhatsApp Application Confirmation & Document Checklist Message Builder
 */
export function buildAcceptanceChecklistWhatsAppMessage({
  customerId,
  customerName,
  serviceName,
  applicationDate,
  checklistServiceName,
  items,
  includeConfirmation,
  includeChecklist,
}: {
  customerId?: string;
  customerName?: string;
  serviceName?: string;
  applicationDate?: string;
  checklistServiceName?: string | null;
  items: ChecklistDocumentItem[];
  includeConfirmation: boolean;
  includeChecklist: boolean;
}): string {
  if (!includeConfirmation && !includeChecklist) return "";

  const safeId = customerId || "AN-Pending";
  const safeName = customerName || "Customer";
  const safeService = checklistServiceName || serviceName || "Online Service";
  const safeDate = applicationDate || "-";

  const sections: string[] = [];

  if (includeConfirmation) {
    sections.push(`🎉 *AIRNET COMPUTERS – APPLICATION CONFIRMATION*

Dear *${safeName}*,

Your application has been successfully accepted! ✅

📋 *APPLICATION DETAILS*

🆔 Customer ID: ${safeId}
👤 Customer Name: ${safeName}
📝 Applied Service: ${serviceName || safeService}
📅 Application Date: ${safeDate}
📌 Application Status: Accepted`);
  }

  const checklistBody = formatDocumentChecklistLines(items);
  if (includeChecklist && checklistBody) {
    const headerLines = !includeConfirmation
      ? `🆔 Customer ID: ${safeId}\n👤 Customer Name: ${safeName}\n\n`
      : "";
    sections.push(`${headerLines}📂 *DOCUMENTS REQUIRED*

Please arrange the following documents for your *${safeService}* application:

${checklistBody}`);
  }

  sections.push(`📢 *IMPORTANT INSTRUCTIONS*

• Please arrange the applicable documents.
• Ensure that the information and documents are clear and readable.
• Contact AIRNET COMPUTERS if you need assistance.
• The final document requirements may depend on the applicable government department and your individual case.

📍 *AIRNET COMPUTERS*
Haralayya Chowk, Basavakalyan

📍 Google Maps:
${AIRNET_MAPS_URL}

📞 Helpline: ${AIRNET_HELPLINE_DISPLAY}

Thank you for choosing AIRNET COMPUTERS! 🙏

*Your Trusted Digital Service Partner.*`);

  return sections.join("\n\n");
}
