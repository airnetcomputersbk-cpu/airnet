import {
  db,
  pool,
  checklistServicesTable,
  serviceDocumentChecklistsTable,
  servicesTable,
} from "@workspace/db";
import { asc, eq, inArray } from "drizzle-orm";

export type SeedDocumentItem = {
  documentName: string;
  documentIcon: string;
  documentDescription?: string | null;
  requirementType: "Generally Required" | "Mandatory" | "Conditional" | "Optional";
  conditionalTag?: "If Applicable" | "If Available" | null;
};

export type SeedChecklistService = {
  serviceKey: string;
  linkedServiceId?: string | null;
  serviceName: string;
  category: string;
  displayOrder: number;
  aliases?: string[];
  items: SeedDocumentItem[];
};

export const DOCX_DEFAULT_CHECKLIST_SERVICES: SeedChecklistService[] = [
  // =========================================================================
  // CERTIFICATES
  // =========================================================================
  {
    serviceKey: "income-certificate",
    linkedServiceId: "income-certificate",
    serviceName: "Income Certificate",
    category: "Certificates",
    displayOrder: 1,
    aliases: ["income certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Ration card", documentIcon: "🪪", requirementType: "Generally Required" },
      {
        documentName: "Salary slip or employer certificate",
        documentIcon: "📑",
        documentDescription: "If applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
      {
        documentName: "Transfer Certificate (TC) or school records (Shala Dakhila)",
        documentIcon: "🎓",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "caste-certificate",
    linkedServiceId: "caste-certificate",
    serviceName: "Caste Certificate",
    category: "Certificates",
    displayOrder: 2,
    aliases: ["caste certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Ration card", documentIcon: "🪪", requirementType: "Generally Required" },
      {
        documentName: "Salary slip or employer certificate",
        documentIcon: "📑",
        documentDescription: "If applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
      {
        documentName: "Transfer Certificate (TC) or school records (Shala Dakhila)",
        documentIcon: "🎓",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "caste-and-income-certificate",
    linkedServiceId: null,
    serviceName: "Caste and Income Certificate",
    category: "Certificates",
    displayOrder: 3,
    aliases: ["caste and income certificate", "caste & income certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Ration card", documentIcon: "🪪", requirementType: "Generally Required" },
      {
        documentName: "Salary slip or employer certificate",
        documentIcon: "📑",
        documentDescription: "If applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
      {
        documentName: "Transfer Certificate (TC) or school records (Shala Dakhila)",
        documentIcon: "🎓",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "residence-certificate",
    linkedServiceId: null,
    serviceName: "Residence Certificate",
    category: "Certificates",
    displayOrder: 4,
    aliases: ["residence certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Ration card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Voter ID", documentIcon: "🪪", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "domicile-certificate",
    linkedServiceId: null,
    serviceName: "Domicile Certificate",
    category: "Certificates",
    displayOrder: 5,
    aliases: ["domicile certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Residence proof", documentIcon: "🏠", requirementType: "Generally Required" },
      { documentName: "School/study certificates", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Birth certificate", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Ration card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Photo", documentIcon: "📸", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "obc-certificate",
    linkedServiceId: null,
    serviceName: "OBC Certificate",
    category: "Certificates",
    displayOrder: 6,
    aliases: ["obc certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Caste proof", documentIcon: "📄", requirementType: "Generally Required" },
      { documentName: "Family caste certificate", documentIcon: "👪", requirementType: "Generally Required" },
      { documentName: "Income certificate", documentIcon: "📑", requirementType: "Generally Required" },
      { documentName: "Residence proof", documentIcon: "🏠", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "minority-certificate",
    linkedServiceId: null,
    serviceName: "Minority Certificate",
    category: "Certificates",
    displayOrder: 7,
    aliases: ["minority certificate"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Community proof", documentIcon: "📄", requirementType: "Generally Required" },
      { documentName: "Residence proof", documentIcon: "🏠", requirementType: "Generally Required" },
      { documentName: "School records", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Photograph", documentIcon: "📸", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "family-tree-vamshavruksha",
    linkedServiceId: null,
    serviceName: "Family Tree / Vamshavruksha",
    category: "Certificates",
    displayOrder: 8,
    aliases: ["family tree / vamshavruksha", "family tree", "vamshavruksha"],
    items: [
      { documentName: "Aadhaar", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Family ration card", documentIcon: "👪", requirementType: "Generally Required" },
      { documentName: "Birth/death certificates", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Relationship documents", documentIcon: "📄", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "disability-certificate",
    linkedServiceId: null,
    serviceName: "Disability Certificate",
    category: "Certificates",
    displayOrder: 9,
    aliases: ["disability certificate"],
    items: [
      { documentName: "Identity proof", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Address proof", documentIcon: "🏠", requirementType: "Generally Required" },
      { documentName: "Medical records", documentIcon: "🏥", requirementType: "Generally Required" },
      { documentName: "Photographs", documentIcon: "📸", requirementType: "Generally Required" },
      {
        documentName: "Examination by authorized medical authority",
        documentIcon: "🩺",
        requirementType: "Generally Required",
      },
    ],
  },

  // =========================================================================
  // BIRTH, DEATH AND MARRIAGE
  // =========================================================================
  {
    serviceKey: "birth-certificate",
    linkedServiceId: null,
    serviceName: "Birth Certificate",
    category: "Birth, Death and Marriage",
    displayOrder: 10,
    aliases: ["birth certificate"],
    items: [
      {
        documentName: "Hospital birth record or birth notification",
        documentIcon: "🏥",
        requirementType: "Generally Required",
      },
      {
        documentName: "Parents' identity and address proof",
        documentIcon: "🪪",
        requirementType: "Generally Required",
      },
      { documentName: "Application details", documentIcon: "📝", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "death-certificate",
    linkedServiceId: null,
    serviceName: "Death Certificate",
    category: "Birth, Death and Marriage",
    displayOrder: 11,
    aliases: ["death certificate"],
    items: [
      {
        documentName: "Hospital death report or medical certificate",
        documentIcon: "🏥",
        requirementType: "Generally Required",
      },
      { documentName: "Deceased person's details", documentIcon: "📄", requirementType: "Generally Required" },
      { documentName: "Applicant ID", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Address details", documentIcon: "🏠", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "birth-certificate-correction",
    linkedServiceId: null,
    serviceName: "Birth Certificate Correction",
    category: "Birth, Death and Marriage",
    displayOrder: 12,
    aliases: ["birth certificate correction"],
    items: [
      { documentName: "Existing birth certificate", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Hospital record", documentIcon: "🏥", requirementType: "Generally Required" },
      { documentName: "Parents' ID", documentIcon: "🪪", requirementType: "Generally Required" },
      {
        documentName: "Supporting proof of correct details",
        documentIcon: "📑",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "marriage-registration",
    linkedServiceId: null,
    serviceName: "Marriage Registration",
    category: "Birth, Death and Marriage",
    displayOrder: 13,
    aliases: ["marriage registration"],
    items: [
      { documentName: "Age proof of bride and groom", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Address proof", documentIcon: "🏠", requirementType: "Generally Required" },
      { documentName: "Photographs", documentIcon: "📸", requirementType: "Generally Required" },
      { documentName: "Marriage proof", documentIcon: "💍", requirementType: "Generally Required" },
      {
        documentName: "Identity documents and witnesses' IDs",
        documentIcon: "🪪",
        requirementType: "Generally Required",
      },
    ],
  },

  // =========================================================================
  // GOVERNMENT AND IDENTITY SERVICES
  // =========================================================================
  {
    serviceKey: "application-for-371-j",
    linkedServiceId: null,
    serviceName: "Application for 371(J)",
    category: "Government and Identity Services",
    displayOrder: 14,
    aliases: ["application for 371(j)", "application for 371 (j)", "371(j)", "371 (j)"],
    items: [
      { documentName: "Aadhar Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Student Photo-1", documentIcon: "📸", requirementType: "Generally Required" },
      { documentName: "Study Certificate 1 to 10", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "10 Marks Card", documentIcon: "📑", requirementType: "Generally Required" },
      { documentName: "Voter Id Card / Parents", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Residential Certificate", documentIcon: "🏠", requirementType: "Generally Required" },
      { documentName: "10-Std. TC", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Ration Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Family Tree", documentIcon: "👪", requirementType: "Generally Required" },
      { documentName: "Birth Certificate", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Tax paid Receipt", documentIcon: "🧾", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "new-pan-card-application",
    linkedServiceId: null,
    serviceName: "New PAN Card Application",
    category: "Government and Identity Services",
    displayOrder: 15,
    aliases: ["new pan card application", "new pan card"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Passport size photo", documentIcon: "📸", requirementType: "Generally Required" },
      { documentName: "Signature", documentIcon: "✍️", requirementType: "Generally Required" },
      {
        documentName: "Voter id card or Matriculation Certificate",
        documentIcon: "🪪",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "pan-card-correction",
    linkedServiceId: null,
    serviceName: "PAN Card Correction",
    category: "Government and Identity Services",
    displayOrder: 16,
    aliases: ["pan card correction"],
    items: [
      { documentName: "Existing Pan card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Passport size photo", documentIcon: "📸", requirementType: "Generally Required" },
      { documentName: "Signature", documentIcon: "✍️", requirementType: "Generally Required" },
      {
        documentName: "Voter id card or Matriculation Certificate",
        documentIcon: "🪪",
        requirementType: "Generally Required",
      },
    ],
  },
  {
    serviceKey: "new-voter-id-application",
    linkedServiceId: null,
    serviceName: "New Voter ID Application",
    category: "Government and Identity Services",
    displayOrder: 17,
    aliases: ["new voter id application", "new voter id"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Photo", documentIcon: "📸", requirementType: "Generally Required" },
      { documentName: "Family Member's Voter Id Card", documentIcon: "🪪", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "voter-id-correction",
    linkedServiceId: null,
    serviceName: "Voter ID Correction",
    category: "Government and Identity Services",
    displayOrder: 18,
    aliases: ["voter id correction"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Proof for applicable correction", documentIcon: "📑", requirementType: "Generally Required" },
      {
        documentName: "Marriage Certificate",
        documentIcon: "💍",
        documentDescription: "If Applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
    ],
  },
  {
    serviceKey: "new-passport-application",
    linkedServiceId: null,
    serviceName: "New Passport Application",
    category: "Government and Identity Services",
    displayOrder: 19,
    aliases: ["new passport application"],
    items: [
      { documentName: "Aadhaar Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "PAN Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "10th Marks card", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Birth Certificate", documentIcon: "📜", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "passport-renewal",
    linkedServiceId: null,
    serviceName: "Passport Renewal",
    category: "Government and Identity Services",
    displayOrder: 20,
    aliases: ["passport renewal"],
    items: [
      { documentName: "Existing Passport", documentIcon: "📘", requirementType: "Generally Required" },
      { documentName: "Aadhaar Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "PAN Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "10th Marks card", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Birth Certificate", documentIcon: "📜", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "passport-correction",
    linkedServiceId: null,
    serviceName: "Passport Correction",
    category: "Government and Identity Services",
    displayOrder: 21,
    aliases: ["passport correction", "correction in passport"],
    items: [
      { documentName: "Existing Passport", documentIcon: "📘", requirementType: "Generally Required" },
      { documentName: "Aadhaar Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "PAN Card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "10th Marks card", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "Birth Certificate and Newspaper Ads", documentIcon: "📰", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "udyam-certificate",
    linkedServiceId: "udyam-certificate",
    serviceName: "Udyam Certificate",
    category: "Government and Identity Services",
    displayOrder: 22,
    aliases: ["udyam certificate", "udyam certificate (msme)"],
    items: [
      { documentName: "Aadhaar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "PAN Card", documentIcon: "🪪", requirementType: "Generally Required" },
      {
        documentName: "GSTIN",
        documentIcon: "🧾",
        documentDescription: "If applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
      { documentName: "Bank Account Passbook", documentIcon: "🏦", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "udyam-certificate-correction",
    linkedServiceId: null,
    serviceName: "Udyam Certificate Correction",
    category: "Government and Identity Services",
    displayOrder: 23,
    aliases: ["udyam certificate correction"],
    items: [
      { documentName: "Existing Udyam certificate", documentIcon: "📜", requirementType: "Generally Required" },
      { documentName: "Proof of correction", documentIcon: "📑", requirementType: "Generally Required" },
    ],
  },

  // =========================================================================
  // EMPLOYMENT AND SCHOLARSHIPS
  // =========================================================================
  {
    serviceKey: "government-job-application",
    linkedServiceId: "govt-jobs",
    serviceName: "Government Job Application",
    category: "Employment and Scholarships",
    displayOrder: 24,
    aliases: ["government job application", "government job online applications"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Digi Locker's Credentials", documentIcon: "🔐", requirementType: "Generally Required" },
      { documentName: "Income & Caste Certificate", documentIcon: "📑", requirementType: "Generally Required" },
      {
        documentName: "371 (j)",
        documentIcon: "📄",
        documentDescription: "If available",
        requirementType: "Conditional",
        conditionalTag: "If Available",
      },
      { documentName: "SSLC, PUC, Degree, PG marks Cards, etc.", documentIcon: "🎓", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "pre-matric-scholarship",
    linkedServiceId: null,
    serviceName: "Pre-matric Scholarship",
    category: "Employment and Scholarships",
    displayOrder: 25,
    aliases: ["pre-matric scholarship", "pre matric scholarship"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Income & caste", documentIcon: "📑", requirementType: "Generally Required" },
      { documentName: "Student's STS Number", documentIcon: "🆔", requirementType: "Generally Required" },
    ],
  },
  {
    serviceKey: "post-matric-scholarship",
    linkedServiceId: null,
    serviceName: "Post Matric Scholarship",
    category: "Employment and Scholarships",
    displayOrder: 26,
    aliases: ["post matric scholarship", "post-matric scholarship"],
    items: [
      { documentName: "Aadhar card", documentIcon: "🪪", requirementType: "Generally Required" },
      { documentName: "Income & caste", documentIcon: "📑", requirementType: "Generally Required" },
      { documentName: "Student's STS Number", documentIcon: "🆔", requirementType: "Generally Required" },
      { documentName: "SSLC, PUC, Degree, PG marks Cards", documentIcon: "🎓", requirementType: "Generally Required" },
      { documentName: "University Number (USN)", documentIcon: "🆔", requirementType: "Generally Required" },
      {
        documentName: "Admission Order",
        documentIcon: "📄",
        documentDescription: "If Applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
      {
        documentName: "CET No",
        documentIcon: "🆔",
        documentDescription: "If Applicable",
        requirementType: "Conditional",
        conditionalTag: "If Applicable",
      },
    ],
  },
];

// Combined public service dropdown items that deliberately map to multiple distinct checklist options
// (never silently picking New vs Correction or Pre vs Post on the customer's behalf)
const COMBINED_PUBLIC_SERVICE_CANDIDATES: Record<string, string[]> = {
  "pan-card": ["new-pan-card-application", "pan-card-correction"],
  "pan card (new application / correction)": ["new-pan-card-application", "pan-card-correction"],
  "voter-id": ["new-voter-id-application", "voter-id-correction"],
  "voter id card (new application / correction)": ["new-voter-id-application", "voter-id-correction"],
  "passport": ["new-passport-application", "passport-renewal", "passport-correction"],
  "passport (new application / renewal / correction)": ["new-passport-application", "passport-renewal", "passport-correction"],
  "scholarships": ["pre-matric-scholarship", "post-matric-scholarship"],
  "scholarships (new application / renewal)": ["pre-matric-scholarship", "post-matric-scholarship"],
  "domicile-certificate": ["domicile-certificate", "residence-certificate"],
  "domicile / residence certificate": ["domicile-certificate", "residence-certificate"],
  "birth-death-cert": ["birth-certificate", "death-certificate", "birth-certificate-correction"],
  "birth & death certificate": ["birth-certificate", "death-certificate", "birth-certificate-correction"],
};

export function normalizeChecklistKey(val?: string | null): string {
  return (val || "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

let seedPromise: Promise<void> | null = null;

export async function seedDocumentChecklists(forceMissingOnly = true): Promise<{ insertedServices: number; insertedItems: number }> {
  const existingServices = await db.select().from(checklistServicesTable);
  const existingByKey = new Map(existingServices.map((s) => [s.serviceKey, s]));

  // Look up valid service IDs in servicesTable so FK references only point to existing rows
  const publicServices = await db.select({ id: servicesTable.id }).from(servicesTable);
  const validPublicIds = new Set(publicServices.map((s) => s.id));

  let insertedServices = 0;
  let insertedItems = 0;

  for (const seed of DOCX_DEFAULT_CHECKLIST_SERVICES) {
    const validLinkedId = seed.linkedServiceId && validPublicIds.has(seed.linkedServiceId) ? seed.linkedServiceId : null;
    let serviceRow = existingByKey.get(seed.serviceKey);

    if (!serviceRow) {
      const [created] = await db
        .insert(checklistServicesTable)
        .values({
          serviceKey: seed.serviceKey,
          serviceId: validLinkedId,
          serviceName: seed.serviceName,
          category: seed.category,
          isActive: true,
          displayOrder: seed.displayOrder,
        })
        .returning();
      serviceRow = created;
      insertedServices++;
    } else if (!forceMissingOnly) {
      // Restore default service metadata
      const [updated] = await db
        .update(checklistServicesTable)
        .set({
          serviceName: seed.serviceName,
          category: seed.category,
          isActive: true,
          displayOrder: seed.displayOrder,
          updatedAt: new Date(),
        })
        .where(eq(checklistServicesTable.id, serviceRow.id))
        .returning();
      serviceRow = updated;
    }

    const existingItems = await db
      .select()
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.checklistServiceId, serviceRow.id));

    if (existingItems.length === 0 || !forceMissingOnly) {
      if (!forceMissingOnly && existingItems.length > 0) {
        await db
          .delete(serviceDocumentChecklistsTable)
          .where(eq(serviceDocumentChecklistsTable.checklistServiceId, serviceRow.id));
      }

      if (seed.items.length > 0) {
        await db.insert(serviceDocumentChecklistsTable).values(
          seed.items.map((item, idx) => ({
            checklistServiceId: serviceRow!.id,
            serviceKey: seed.serviceKey,
            serviceName: seed.serviceName,
            documentName: item.documentName,
            documentIcon: item.documentIcon || "📄",
            documentDescription: item.documentDescription || null,
            requirementType: item.requirementType,
            conditionalTag: item.conditionalTag || null,
            displayOrder: idx + 1,
            isActive: true,
          }))
        );
        insertedItems += seed.items.length;
      }
    }
  }

  return { insertedServices, insertedItems };
}

let schemaEnsured = false;

export async function ensureChecklistTablesExist(): Promise<void> {
  if (schemaEnsured) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS "checklist_services" (
      "id" serial PRIMARY KEY NOT NULL,
      "service_key" text NOT NULL UNIQUE,
      "service_id" text REFERENCES "services"("id") ON DELETE SET NULL,
      "service_name" text NOT NULL,
      "category" text DEFAULT 'General' NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "display_order" integer DEFAULT 0 NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "idx_checklist_services_key" ON "checklist_services" ("service_key");
    CREATE INDEX IF NOT EXISTS "idx_checklist_services_name" ON "checklist_services" ("service_name");
    CREATE INDEX IF NOT EXISTS "idx_checklist_services_active" ON "checklist_services" ("is_active");

    CREATE TABLE IF NOT EXISTS "service_document_checklists" (
      "id" serial PRIMARY KEY NOT NULL,
      "checklist_service_id" integer NOT NULL REFERENCES "checklist_services"("id") ON DELETE CASCADE,
      "service_key" text NOT NULL,
      "service_name" text NOT NULL,
      "document_name" text NOT NULL,
      "document_icon" text DEFAULT '📄' NOT NULL,
      "document_description" text,
      "requirement_type" text DEFAULT 'Generally Required' NOT NULL,
      "conditional_tag" text,
      "display_order" integer DEFAULT 0 NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "idx_doc_checklists_service_id" ON "service_document_checklists" ("checklist_service_id");
    CREATE INDEX IF NOT EXISTS "idx_doc_checklists_service_key" ON "service_document_checklists" ("service_key");
    CREATE INDEX IF NOT EXISTS "idx_doc_checklists_order" ON "service_document_checklists" ("checklist_service_id", "display_order");

    CREATE TABLE IF NOT EXISTS "whatsapp_message_logs" (
      "id" serial PRIMARY KEY NOT NULL,
      "idempotency_key" text NOT NULL UNIQUE,
      "enquiry_id" integer,
      "task_id" integer,
      "customer_id" text NOT NULL,
      "customer_name" text NOT NULL,
      "mobile_number" text NOT NULL,
      "checklist_service_id" integer REFERENCES "checklist_services"("id") ON DELETE SET NULL,
      "service_key" text,
      "service_name" text NOT NULL,
      "include_confirmation" boolean DEFAULT true NOT NULL,
      "include_checklist" boolean DEFAULT true NOT NULL,
      "checklist_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "message_content" text NOT NULL,
      "initiated_by" text DEFAULT 'Admin' NOT NULL,
      "send_status" text DEFAULT 'initiated' NOT NULL,
      "delivery_channel" text DEFAULT 'whatsapp_web' NOT NULL,
      "whatsapp_message_ref" text,
      "failure_reason" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
    CREATE INDEX IF NOT EXISTS "idx_wa_logs_customer_id" ON "whatsapp_message_logs" ("customer_id");
    CREATE INDEX IF NOT EXISTS "idx_wa_logs_enquiry_id" ON "whatsapp_message_logs" ("enquiry_id");
    CREATE INDEX IF NOT EXISTS "idx_wa_logs_task_id" ON "whatsapp_message_logs" ("task_id");
    CREATE INDEX IF NOT EXISTS "idx_wa_logs_status" ON "whatsapp_message_logs" ("send_status");
  `);

  schemaEnsured = true;
}

export async function ensureDocumentChecklistsSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        await ensureChecklistTablesExist();
        const existing = await db.select({ id: checklistServicesTable.id }).from(checklistServicesTable).limit(1);
        if (existing.length === 0) {
          await seedDocumentChecklists(true);
        }
      } finally {
        seedPromise = null;
      }
    })();
  }
  await seedPromise;
}

export async function getAllChecklistsWithItems() {
  await ensureDocumentChecklistsSeeded();

  const [services, items] = await Promise.all([
    db
      .select()
      .from(checklistServicesTable)
      .orderBy(asc(checklistServicesTable.displayOrder), asc(checklistServicesTable.id)),
    db
      .select()
      .from(serviceDocumentChecklistsTable)
      .orderBy(asc(serviceDocumentChecklistsTable.displayOrder), asc(serviceDocumentChecklistsTable.id)),
  ]);

  const itemsByServiceId = new Map<number, typeof items>();
  for (const item of items) {
    const list = itemsByServiceId.get(item.checklistServiceId) || [];
    list.push(item);
    itemsByServiceId.set(item.checklistServiceId, list);
  }

  return services.map((svc) => ({
    ...svc,
    items: itemsByServiceId.get(svc.id) || [],
  }));
}

export async function resolveChecklistForService({
  checklistServiceId,
  serviceId,
  serviceName,
}: {
  checklistServiceId?: number | null;
  serviceId?: string | null;
  serviceName?: string | null;
}) {
  const allChecklists = await getAllChecklistsWithItems();

  // 0. Explicit checklistServiceId selected by admin
  if (checklistServiceId) {
    const exact = allChecklists.find((s) => s.id === Number(checklistServiceId));
    if (exact) {
      return {
        matchStatus: exact.isActive ? "matched" : "disabled",
        matchedService: exact,
        items: exact.isActive ? exact.items.filter((i) => i.isActive) : [],
        candidateServices: [],
      };
    }
  }

  const normId = normalizeChecklistKey(serviceId);
  const normName = normalizeChecklistKey(serviceName);
  const compactName = normName.replace(/\s+/g, "").replace(/[()]/g, "");

  // 1. Check unambiguous combined public service variants (prompt admin to pick New vs Correction, etc.)
  const candidateKeys =
    COMBINED_PUBLIC_SERVICE_CANDIDATES[normId] ||
    COMBINED_PUBLIC_SERVICE_CANDIDATES[normName] ||
    null;

  if (candidateKeys) {
    const candidates = allChecklists.filter((s) => candidateKeys.includes(s.serviceKey) && s.isActive);
    return {
      matchStatus: "ambiguous_group" as const,
      matchedService: null,
      items: [],
      candidateServices: candidates,
    };
  }

  // 2. Direct match by linked serviceId in DB (only if unambiguously mapped)
  if (normId) {
    const byLinkedId = allChecklists.find(
      (s) => s.serviceId && normalizeChecklistKey(s.serviceId) === normId
    );
    if (byLinkedId) {
      return {
        matchStatus: byLinkedId.isActive ? "matched" : "disabled",
        matchedService: byLinkedId,
        items: byLinkedId.isActive ? byLinkedId.items.filter((i) => i.isActive) : [],
        candidateServices: [],
      };
    }

    const byKey = allChecklists.find((s) => normalizeChecklistKey(s.serviceKey) === normId);
    if (byKey) {
      return {
        matchStatus: byKey.isActive ? "matched" : "disabled",
        matchedService: byKey,
        items: byKey.isActive ? byKey.items.filter((i) => i.isActive) : [],
        candidateServices: [],
      };
    }
  }

  // 3. Exact match by serviceName, normalized serviceName, or explicit DOCX alias
  if (normName) {
    const exactByName = allChecklists.find((s) => {
      const sNorm = normalizeChecklistKey(s.serviceName);
      const sCompact = sNorm.replace(/\s+/g, "").replace(/[()]/g, "");
      if (sNorm === normName || sCompact === compactName) return true;
      const seed = DOCX_DEFAULT_CHECKLIST_SERVICES.find((d) => d.serviceKey === s.serviceKey);
      return Boolean(
        seed?.aliases?.some((alias) => {
          const aNorm = normalizeChecklistKey(alias);
          return aNorm === normName || aNorm.replace(/\s+/g, "").replace(/[()]/g, "") === compactName;
        })
      );
    });

    if (exactByName) {
      return {
        matchStatus: exactByName.isActive ? "matched" : "disabled",
        matchedService: exactByName,
        items: exactByName.isActive ? exactByName.items.filter((i) => i.isActive) : [],
        candidateServices: [],
      };
    }
  }

  // 4. Do NOT auto-match unrelated services on fuzzy similarity
  return {
    matchStatus: "not_configured" as const,
    matchedService: null,
    items: [],
    candidateServices: [],
  };
}
