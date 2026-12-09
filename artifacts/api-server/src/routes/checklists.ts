import { Router } from "express";
import {
  db,
  checklistServicesTable,
  serviceDocumentChecklistsTable,
  whatsappMessageLogsTable,
  type ChecklistSnapshotItem,
} from "@workspace/db";
import { asc, desc, eq } from "drizzle-orm";
import {
  DOCX_DEFAULT_CHECKLIST_SERVICES,
  ensureDocumentChecklistsSeeded,
  getAllChecklistsWithItems,
  resolveChecklistForService,
  seedDocumentChecklists,
} from "../lib/document-checklist-seed";
import { broadcastEvent } from "../lib/events";

export const checklistsRouter = Router();

const VALID_REQUIREMENT_TYPES = new Set([
  "Generally Required",
  "Mandatory",
  "Conditional",
  "Optional",
]);

function slugifyServiceKey(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `service-${Date.now()}`;
}

function sanitizeMobile(phone: unknown): string | null {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const last10 = digits.slice(-10);
  if (!/^[6-9]\d{9}$/.test(last10) && digits.length === 10) {
    // Allow any 10-digit numeric test phone while rejecting clearly malformed short strings
    return /^\d{10}$/.test(last10) ? last10 : null;
  }
  return last10;
}

// ---------------------------------------------------------------------------
// 1. GET /api/admin/checklists — List all service checklists & their documents
// ---------------------------------------------------------------------------
checklistsRouter.get("/checklists", async (_req, res) => {
  try {
    const services = await getAllChecklistsWithItems();
    res.json({ services });
  } catch (err: any) {
    console.error("[checklists] Failed to load checklists:", err);
    res.status(500).json({ error: "Failed to load document checklists" });
  }
});

// ---------------------------------------------------------------------------
// 2. GET /api/admin/checklists/resolve — Match enquiry/application service
// ---------------------------------------------------------------------------
checklistsRouter.get("/checklists/resolve", async (req, res) => {
  try {
    const checklistServiceId = req.query.checklistServiceId
      ? Number(req.query.checklistServiceId)
      : null;
    const serviceId = typeof req.query.serviceId === "string" ? req.query.serviceId : null;
    const serviceName = typeof req.query.serviceName === "string" ? req.query.serviceName : null;

    const [resolution, allServices] = await Promise.all([
      resolveChecklistForService({ checklistServiceId, serviceId, serviceName }),
      getAllChecklistsWithItems(),
    ]);

    res.json({
      ...resolution,
      allServices: allServices.map((s) => ({
        id: s.id,
        serviceKey: s.serviceKey,
        serviceId: s.serviceId,
        serviceName: s.serviceName,
        category: s.category,
        isActive: s.isActive,
        itemCount: s.items.filter((i) => i.isActive).length,
      })),
    });
  } catch (err: any) {
    console.error("[checklists] Failed to resolve checklist:", err);
    res.status(500).json({ error: "Failed to resolve service document checklist" });
  }
});

// ---------------------------------------------------------------------------
// 3. POST /api/admin/checklists/services — Create a new service checklist
// ---------------------------------------------------------------------------
checklistsRouter.post("/checklists/services", async (req, res) => {
  try {
    await ensureDocumentChecklistsSeeded();
    const { serviceName, category, serviceId, isActive, items } = req.body || {};

    if (!serviceName || typeof serviceName !== "string" || !serviceName.trim()) {
      res.status(400).json({ error: "Service name is required." });
      return;
    }

    const cleanName = serviceName.trim();
    const baseKey = slugifyServiceKey(cleanName);
    let finalKey = baseKey;
    let suffix = 1;
    while (true) {
      const existing = await db
        .select({ id: checklistServicesTable.id })
        .from(checklistServicesTable)
        .where(eq(checklistServicesTable.serviceKey, finalKey));
      if (existing.length === 0) break;
      suffix++;
      finalKey = `${baseKey}-${suffix}`;
    }

    const existingAll = await db
      .select({ displayOrder: checklistServicesTable.displayOrder })
      .from(checklistServicesTable);
    const maxOrder = existingAll.reduce((m, s) => Math.max(m, s.displayOrder || 0), 0);

    const [createdService] = await db
      .insert(checklistServicesTable)
      .values({
        serviceKey: finalKey,
        serviceId: typeof serviceId === "string" && serviceId.trim() ? serviceId.trim() : null,
        serviceName: cleanName,
        category: typeof category === "string" && category.trim() ? category.trim() : "General",
        isActive: isActive !== false,
        displayOrder: maxOrder + 1,
      })
      .returning();

    let createdItems: any[] = [];
    if (Array.isArray(items) && items.length > 0) {
      const cleanItems = items
        .filter((i: any) => i && typeof i.documentName === "string" && i.documentName.trim())
        .map((i: any, idx: number) => ({
          checklistServiceId: createdService.id,
          serviceKey: createdService.serviceKey,
          serviceName: createdService.serviceName,
          documentName: i.documentName.trim(),
          documentIcon: (i.documentIcon && String(i.documentIcon).trim()) || "📄",
          documentDescription:
            typeof i.documentDescription === "string" && i.documentDescription.trim()
              ? i.documentDescription.trim()
              : null,
          requirementType: VALID_REQUIREMENT_TYPES.has(i.requirementType)
            ? i.requirementType
            : "Generally Required",
          conditionalTag:
            i.conditionalTag === "If Applicable" || i.conditionalTag === "If Available"
              ? i.conditionalTag
              : null,
          displayOrder: idx + 1,
          isActive: i.isActive !== false,
        }));

      if (cleanItems.length > 0) {
        createdItems = await db
          .insert(serviceDocumentChecklistsTable)
          .values(cleanItems)
          .returning();
      }
    }

    broadcastEvent("checklists", "create", createdService);
    res.status(201).json({ ...createdService, items: createdItems });
  } catch (err: any) {
    console.error("[checklists] Failed to create checklist service:", err);
    res.status(500).json({ error: err.message || "Failed to create checklist service" });
  }
});

// ---------------------------------------------------------------------------
// 4. PATCH /api/admin/checklists/services/:id — Update service metadata / toggle
// ---------------------------------------------------------------------------
checklistsRouter.patch("/checklists/services/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid checklist service ID" });
      return;
    }

    const [existing] = await db
      .select()
      .from(checklistServicesTable)
      .where(eq(checklistServicesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Checklist service not found" });
      return;
    }

    const { serviceName, category, isActive, serviceId, displayOrder } = req.body || {};
    const updatePayload: Record<string, any> = { updatedAt: new Date() };
    if (typeof serviceName === "string" && serviceName.trim()) {
      updatePayload.serviceName = serviceName.trim();
    }
    if (typeof category === "string" && category.trim()) {
      updatePayload.category = category.trim();
    }
    if (typeof isActive === "boolean") {
      updatePayload.isActive = isActive;
    }
    if (serviceId !== undefined) {
      updatePayload.serviceId = typeof serviceId === "string" && serviceId.trim() ? serviceId.trim() : null;
    }
    if (typeof displayOrder === "number") {
      updatePayload.displayOrder = displayOrder;
    }

    const [updated] = await db
      .update(checklistServicesTable)
      .set(updatePayload)
      .where(eq(checklistServicesTable.id, id))
      .returning();

    if (updatePayload.serviceName) {
      await db
        .update(serviceDocumentChecklistsTable)
        .set({ serviceName: updatePayload.serviceName, updatedAt: new Date() })
        .where(eq(serviceDocumentChecklistsTable.checklistServiceId, id));
    }

    const items = await db
      .select()
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.checklistServiceId, id))
      .orderBy(asc(serviceDocumentChecklistsTable.displayOrder), asc(serviceDocumentChecklistsTable.id));

    broadcastEvent("checklists", "update", updated);
    res.json({ ...updated, items });
  } catch (err: any) {
    console.error("[checklists] Failed to update checklist service:", err);
    res.status(500).json({ error: "Failed to update checklist service" });
  }
});

// ---------------------------------------------------------------------------
// 5. DELETE /api/admin/checklists/services/:id — Delete a service checklist
// ---------------------------------------------------------------------------
checklistsRouter.delete("/checklists/services/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid checklist service ID" });
      return;
    }

    await db.delete(checklistServicesTable).where(eq(checklistServicesTable.id, id));
    broadcastEvent("checklists", "delete", { id });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[checklists] Failed to delete checklist service:", err);
    res.status(500).json({ error: "Failed to delete checklist service" });
  }
});

// ---------------------------------------------------------------------------
// 6. POST /api/admin/checklists/restore-defaults — Restore DOCX defaults
// ---------------------------------------------------------------------------
checklistsRouter.post("/checklists/restore-defaults", async (req, res) => {
  try {
    const { serviceKey } = req.body || {};

    if (typeof serviceKey === "string" && serviceKey.trim()) {
      const seed = DOCX_DEFAULT_CHECKLIST_SERVICES.find((s) => s.serviceKey === serviceKey.trim());
      if (!seed) {
        res.status(404).json({ error: "No built-in DOCX default found for this service" });
        return;
      }

      let [svc] = await db
        .select()
        .from(checklistServicesTable)
        .where(eq(checklistServicesTable.serviceKey, seed.serviceKey));

      if (!svc) {
        [svc] = await db
          .insert(checklistServicesTable)
          .values({
            serviceKey: seed.serviceKey,
            serviceName: seed.serviceName,
            category: seed.category,
            isActive: true,
            displayOrder: seed.displayOrder,
          })
          .returning();
      } else {
        [svc] = await db
          .update(checklistServicesTable)
          .set({
            serviceName: seed.serviceName,
            category: seed.category,
            isActive: true,
            updatedAt: new Date(),
          })
          .where(eq(checklistServicesTable.id, svc.id))
          .returning();
      }

      await db
        .delete(serviceDocumentChecklistsTable)
        .where(eq(serviceDocumentChecklistsTable.checklistServiceId, svc.id));

      await db.insert(serviceDocumentChecklistsTable).values(
        seed.items.map((item, idx) => ({
          checklistServiceId: svc.id,
          serviceKey: seed.serviceKey,
          serviceName: seed.serviceName,
          documentName: item.documentName,
          documentIcon: item.documentIcon,
          documentDescription: item.documentDescription || null,
          requirementType: item.requirementType,
          conditionalTag: item.conditionalTag || null,
          displayOrder: idx + 1,
          isActive: true,
        }))
      );
    } else {
      await seedDocumentChecklists(false);
    }

    const services = await getAllChecklistsWithItems();
    broadcastEvent("checklists", "update");
    res.json({ success: true, services });
  } catch (err: any) {
    console.error("[checklists] Failed to restore default checklists:", err);
    res.status(500).json({ error: "Failed to restore default checklists" });
  }
});

// ---------------------------------------------------------------------------
// 7. POST /api/admin/checklists/services/:id/items — Add document requirement
// ---------------------------------------------------------------------------
checklistsRouter.post("/checklists/services/:id/items", async (req, res) => {
  try {
    const checklistServiceId = Number(req.params.id);
    const [svc] = await db
      .select()
      .from(checklistServicesTable)
      .where(eq(checklistServicesTable.id, checklistServiceId));

    if (!svc) {
      res.status(404).json({ error: "Checklist service not found" });
      return;
    }

    const {
      documentName,
      documentIcon,
      documentDescription,
      requirementType,
      conditionalTag,
      isActive,
    } = req.body || {};

    if (!documentName || typeof documentName !== "string" || !documentName.trim()) {
      res.status(400).json({ error: "Document name is required." });
      return;
    }

    const existingItems = await db
      .select({ displayOrder: serviceDocumentChecklistsTable.displayOrder })
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.checklistServiceId, checklistServiceId));
    const maxOrder = existingItems.reduce((m, i) => Math.max(m, i.displayOrder || 0), 0);

    const [createdItem] = await db
      .insert(serviceDocumentChecklistsTable)
      .values({
        checklistServiceId,
        serviceKey: svc.serviceKey,
        serviceName: svc.serviceName,
        documentName: documentName.trim(),
        documentIcon: (documentIcon && String(documentIcon).trim()) || "📄",
        documentDescription:
          typeof documentDescription === "string" && documentDescription.trim()
            ? documentDescription.trim()
            : null,
        requirementType: VALID_REQUIREMENT_TYPES.has(requirementType)
          ? requirementType
          : "Generally Required",
        conditionalTag:
          conditionalTag === "If Applicable" || conditionalTag === "If Available"
            ? conditionalTag
            : null,
        displayOrder: maxOrder + 1,
        isActive: isActive !== false,
      })
      .returning();

    await db
      .update(checklistServicesTable)
      .set({ updatedAt: new Date() })
      .where(eq(checklistServicesTable.id, checklistServiceId));

    broadcastEvent("checklists", "update", createdItem);
    res.status(201).json(createdItem);
  } catch (err: any) {
    console.error("[checklists] Failed to add document item:", err);
    res.status(500).json({ error: "Failed to add document requirement" });
  }
});

// ---------------------------------------------------------------------------
// 8. PATCH /api/admin/checklists/items/:itemId — Edit document requirement
// ---------------------------------------------------------------------------
checklistsRouter.patch("/checklists/items/:itemId", async (req, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const [existing] = await db
      .select()
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.id, itemId));

    if (!existing) {
      res.status(404).json({ error: "Document requirement not found" });
      return;
    }

    const {
      documentName,
      documentIcon,
      documentDescription,
      requirementType,
      conditionalTag,
      displayOrder,
      isActive,
    } = req.body || {};

    const updatePayload: Record<string, any> = { updatedAt: new Date() };
    if (typeof documentName === "string" && documentName.trim()) {
      updatePayload.documentName = documentName.trim();
    }
    if (typeof documentIcon === "string" && documentIcon.trim()) {
      updatePayload.documentIcon = documentIcon.trim();
    }
    if (documentDescription !== undefined) {
      updatePayload.documentDescription =
        typeof documentDescription === "string" && documentDescription.trim()
          ? documentDescription.trim()
          : null;
    }
    if (requirementType && VALID_REQUIREMENT_TYPES.has(requirementType)) {
      updatePayload.requirementType = requirementType;
      if (requirementType !== "Conditional" && conditionalTag === undefined) {
        updatePayload.conditionalTag = null;
      }
    }
    if (conditionalTag !== undefined) {
      updatePayload.conditionalTag =
        conditionalTag === "If Applicable" || conditionalTag === "If Available"
          ? conditionalTag
          : null;
    }
    if (typeof displayOrder === "number") {
      updatePayload.displayOrder = displayOrder;
    }
    if (typeof isActive === "boolean") {
      updatePayload.isActive = isActive;
    }

    const [updated] = await db
      .update(serviceDocumentChecklistsTable)
      .set(updatePayload)
      .where(eq(serviceDocumentChecklistsTable.id, itemId))
      .returning();

    await db
      .update(checklistServicesTable)
      .set({ updatedAt: new Date() })
      .where(eq(checklistServicesTable.id, existing.checklistServiceId));

    broadcastEvent("checklists", "update", updated);
    res.json(updated);
  } catch (err: any) {
    console.error("[checklists] Failed to update document item:", err);
    res.status(500).json({ error: "Failed to update document requirement" });
  }
});

// ---------------------------------------------------------------------------
// 9. DELETE /api/admin/checklists/items/:itemId — Delete document requirement
// ---------------------------------------------------------------------------
checklistsRouter.delete("/checklists/items/:itemId", async (req, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const [existing] = await db
      .select()
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.id, itemId));

    if (!existing) {
      res.status(404).json({ error: "Document requirement not found" });
      return;
    }

    await db
      .delete(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.id, itemId));

    await db
      .update(checklistServicesTable)
      .set({ updatedAt: new Date() })
      .where(eq(checklistServicesTable.id, existing.checklistServiceId));

    broadcastEvent("checklists", "delete", { id: itemId });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[checklists] Failed to delete document item:", err);
    res.status(500).json({ error: "Failed to delete document requirement" });
  }
});

// ---------------------------------------------------------------------------
// 10. POST /api/admin/checklists/services/:id/reorder — Persist display order
// ---------------------------------------------------------------------------
checklistsRouter.post("/checklists/services/:id/reorder", async (req, res) => {
  try {
    const checklistServiceId = Number(req.params.id);
    const { itemIds } = req.body || {};

    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({ error: "itemIds array is required" });
      return;
    }

    for (let idx = 0; idx < itemIds.length; idx++) {
      const itemId = Number(itemIds[idx]);
      if (!Number.isNaN(itemId)) {
        await db
          .update(serviceDocumentChecklistsTable)
          .set({ displayOrder: idx + 1, updatedAt: new Date() })
          .where(eq(serviceDocumentChecklistsTable.id, itemId));
      }
    }

    await db
      .update(checklistServicesTable)
      .set({ updatedAt: new Date() })
      .where(eq(checklistServicesTable.id, checklistServiceId));

    const updatedItems = await db
      .select()
      .from(serviceDocumentChecklistsTable)
      .where(eq(serviceDocumentChecklistsTable.checklistServiceId, checklistServiceId))
      .orderBy(asc(serviceDocumentChecklistsTable.displayOrder), asc(serviceDocumentChecklistsTable.id));

    broadcastEvent("checklists", "update");
    res.json({ success: true, items: updatedItems });
  } catch (err: any) {
    console.error("[checklists] Failed to reorder items:", err);
    res.status(500).json({ error: "Failed to reorder document requirements" });
  }
});

// ---------------------------------------------------------------------------
// 11. POST /api/admin/whatsapp/send-checklist — Send & log with idempotency
// ---------------------------------------------------------------------------
checklistsRouter.post("/whatsapp/send-checklist", async (req, res) => {
  try {
    await ensureDocumentChecklistsSeeded();
    const {
      idempotencyKey,
      enquiryId,
      taskId,
      customerId,
      customerName,
      mobileNumber,
      checklistServiceId,
      serviceKey,
      serviceName,
      includeConfirmation = true,
      includeChecklist = true,
      checklistSnapshot = [],
      messageContent,
      initiatedBy,
    } = req.body || {};

    const cleanPhone = sanitizeMobile(mobileNumber);
    if (!cleanPhone) {
      res.status(400).json({ error: "Valid 10-digit customer mobile number is required." });
      return;
    }

    if (!messageContent || typeof messageContent !== "string" || !messageContent.trim()) {
      res.status(400).json({ error: "WhatsApp message content cannot be empty." });
      return;
    }

    const effectiveKey =
      typeof idempotencyKey === "string" && idempotencyKey.trim()
        ? idempotencyKey.trim()
        : `wa-${customerId || "cust"}-${enquiryId || taskId || Date.now()}`;

    // Idempotency guard: prevent duplicate sending on repeated clicks, retries, or refreshes
    const [existingLog] = await db
      .select()
      .from(whatsappMessageLogsTable)
      .where(eq(whatsappMessageLogsTable.idempotencyKey, effectiveKey));

    if (existingLog && existingLog.sendStatus === "sent") {
      res.json({
        success: true,
        alreadySent: true,
        mode: existingLog.deliveryChannel,
        whatsappUrl:
          existingLog.deliveryChannel === "whatsapp_web"
            ? `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(existingLog.messageContent)}`
            : undefined,
        log: existingLog,
      });
      return;
    }

    const safeSnapshot: ChecklistSnapshotItem[] = Array.isArray(checklistSnapshot)
      ? checklistSnapshot.map((item: any, idx: number) => ({
          id: typeof item.id === "number" ? item.id : undefined,
          documentName: String(item.documentName || ""),
          documentIcon: String(item.documentIcon || "📄"),
          documentDescription: item.documentDescription ? String(item.documentDescription) : null,
          requirementType: String(item.requirementType || "Generally Required"),
          conditionalTag: item.conditionalTag ? String(item.conditionalTag) : null,
          displayOrder: typeof item.displayOrder === "number" ? item.displayOrder : idx + 1,
        }))
      : [];

    const cloudToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const cloudPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    let sendStatus: "sent" | "failed" = "sent";
    let deliveryChannel: "whatsapp_web" | "cloud_api" = "whatsapp_web";
    let whatsappMessageRef: string | null = `wa.me/91${cleanPhone}`;
    let failureReason: string | null = null;
    let whatsappUrl: string | undefined = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(
      messageContent.trim()
    )}`;

    // If official WhatsApp Cloud API credentials are configured server-side, deliver directly via Graph API
    if (cloudToken && cloudPhoneId) {
      deliveryChannel = "cloud_api";
      whatsappUrl = undefined;
      try {
        const apiRes = await fetch(
          `https://graph.facebook.com/v20.0/${cloudPhoneId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cloudToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: `91${cleanPhone}`,
              type: "text",
              text: { body: messageContent.trim() },
            }),
          }
        );

        const apiData: any = await apiRes.json().catch(() => ({}));
        if (!apiRes.ok) {
          sendStatus = "failed";
          whatsappMessageRef = null;
          failureReason =
            apiData?.error?.message || `WhatsApp API error (HTTP ${apiRes.status})`;
        } else {
          sendStatus = "sent";
          whatsappMessageRef = apiData?.messages?.[0]?.id || "cloud-api-sent";
        }
      } catch (networkErr: any) {
        sendStatus = "failed";
        whatsappMessageRef = null;
        failureReason = networkErr?.message || "Network interruption during WhatsApp API request";
      }
    }

    let logRecord;
    if (existingLog) {
      // Safe retry on previously failed record — update without creating duplicate row
      const [updated] = await db
        .update(whatsappMessageLogsTable)
        .set({
          messageContent: messageContent.trim(),
          includeConfirmation: Boolean(includeConfirmation),
          includeChecklist: Boolean(includeChecklist),
          checklistSnapshot: safeSnapshot,
          sendStatus,
          deliveryChannel,
          whatsappMessageRef,
          failureReason,
          updatedAt: new Date(),
        })
        .where(eq(whatsappMessageLogsTable.id, existingLog.id))
        .returning();
      logRecord = updated;
    } else {
      const [inserted] = await db
        .insert(whatsappMessageLogsTable)
        .values({
          idempotencyKey: effectiveKey,
          enquiryId: typeof enquiryId === "number" ? enquiryId : null,
          taskId: typeof taskId === "number" ? taskId : null,
          customerId: String(customerId || "AN-Pending"),
          customerName: String(customerName || "Customer").trim(),
          mobileNumber: cleanPhone,
          checklistServiceId: typeof checklistServiceId === "number" ? checklistServiceId : null,
          serviceKey: typeof serviceKey === "string" ? serviceKey : null,
          serviceName: String(serviceName || "Online Service").trim(),
          includeConfirmation: Boolean(includeConfirmation),
          includeChecklist: Boolean(includeChecklist),
          checklistSnapshot: safeSnapshot,
          messageContent: messageContent.trim(),
          initiatedBy: typeof initiatedBy === "string" && initiatedBy.trim() ? initiatedBy.trim() : "Admin",
          sendStatus,
          deliveryChannel,
          whatsappMessageRef,
          failureReason,
        })
        .returning();
      logRecord = inserted;
    }

    if (sendStatus === "failed") {
      res.status(502).json({
        success: false,
        error: failureReason || "WhatsApp delivery failed",
        log: logRecord,
      });
      return;
    }

    res.json({
      success: true,
      alreadySent: false,
      mode: deliveryChannel,
      whatsappUrl,
      log: logRecord,
    });
  } catch (err: any) {
    console.error("[checklists] Failed to send/log WhatsApp message:", err);
    res.status(500).json({ error: err.message || "Failed to initiate WhatsApp delivery" });
  }
});

// ---------------------------------------------------------------------------
// 12. PATCH /api/admin/whatsapp/logs/:id/status — Update delivery status (e.g. popup blocked -> failed)
// ---------------------------------------------------------------------------
checklistsRouter.patch("/whatsapp/logs/:id/status", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { sendStatus, failureReason } = req.body || {};
    if (!id || !["initiated", "sent", "failed"].includes(sendStatus)) {
      res.status(400).json({ error: "Valid log id and sendStatus required" });
      return;
    }

    const [updated] = await db
      .update(whatsappMessageLogsTable)
      .set({
        sendStatus,
        failureReason: sendStatus === "failed" ? String(failureReason || "Delivery failed") : null,
        updatedAt: new Date(),
      })
      .where(eq(whatsappMessageLogsTable.id, id))
      .returning();

    res.json({ success: true, log: updated });
  } catch (err: any) {
    console.error("[checklists] Failed to update WhatsApp log status:", err);
    res.status(500).json({ error: "Failed to update WhatsApp log status" });
  }
});

// ---------------------------------------------------------------------------
// 13. GET /api/admin/whatsapp/logs — Audit history (immutable snapshots)
// ---------------------------------------------------------------------------
checklistsRouter.get("/whatsapp/logs", async (req, res) => {
  try {
    await ensureDocumentChecklistsSeeded();
    const customerId = typeof req.query.customerId === "string" ? req.query.customerId.trim() : null;
    const enquiryId = req.query.enquiryId ? Number(req.query.enquiryId) : null;

    let logs;
    if (customerId) {
      logs = await db
        .select()
        .from(whatsappMessageLogsTable)
        .where(eq(whatsappMessageLogsTable.customerId, customerId))
        .orderBy(desc(whatsappMessageLogsTable.createdAt))
        .limit(50);
    } else if (enquiryId) {
      logs = await db
        .select()
        .from(whatsappMessageLogsTable)
        .where(eq(whatsappMessageLogsTable.enquiryId, enquiryId))
        .orderBy(desc(whatsappMessageLogsTable.createdAt))
        .limit(50);
    } else {
      logs = await db
        .select()
        .from(whatsappMessageLogsTable)
        .orderBy(desc(whatsappMessageLogsTable.createdAt))
        .limit(100);
    }

    res.json({ logs });
  } catch (err: any) {
    console.error("[checklists] Failed to fetch WhatsApp logs:", err);
    res.status(500).json({ error: "Failed to fetch WhatsApp message logs" });
  }
});
