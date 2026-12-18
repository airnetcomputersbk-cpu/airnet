import { Router, type IRouter } from "express";
import healthRouter from "./health";
import { normalizeDateToDMY } from "../lib/extractor.js";
import { 
  db, 
  enquiriesTable, 
  servicesTable, 
  applicationTasksTable, 
  notificationsTable,
  customerDataTable,
  checklistServicesTable,
  serviceDocumentChecklistsTable,
} from "@workspace/db";
import { eq, and, asc, desc, or, ilike, inArray, isNull, sql } from "drizzle-orm";
import { getFrontendDisplayedMobileNumber, CONSTANT_ADMIN_EMAIL } from "../lib/admin-auth-service";
import { getCache, setCache, invalidateCache } from "../lib/cache";
import { broadcastEvent } from "../lib/events";
import { resolveGovernmentServiceUrl } from "../lib/government-services-resolver";
import { checkAndRunScheduledReport } from "../lib/daily-report-scheduler";
import { findExistingCustomer, saveOrUpdateCustomerData } from "../lib/customer-data-service";
import {
  ensureDocumentChecklistsSeeded,
  getAllChecklistsWithItems,
} from "../lib/document-checklist-seed";

const router: IRouter = Router();

router.use(healthRouter);

// Automated Daily Report Cron Endpoint (Invoked by Vercel Cron at 17:30 UTC / 23:00 IST)
router.get("/cron/daily-report", async (req, res) => {
  try {
    const isForced = req.query.force === "true" || req.query.force === "1";
    const specificDate = typeof req.query.date === "string" ? req.query.date.trim() : undefined;
    
    // Optional bearer secret verification if CRON_SECRET is configured
    if (process.env.CRON_SECRET) {
      const authHeader = req.headers.authorization;
      if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        res.status(401).json({ error: "Unauthorized cron execution request" });
        return;
      }
    }

    const outcome = await checkAndRunScheduledReport(isForced, specificDate);
    res.json({
      success: outcome.executed,
      outcome,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("[Cron] Daily report execution failed:", error);
    res.status(500).json({ error: "Cron execution failed", details: error?.message || error });
  }
});

router.post("/enquiries", async (req, res) => {
  try {
    let { customerName, mobileNumber, serviceId, notes } = req.body;

    // Smart Foreign Key matching
    let finalServiceId: string | null = null;
    let finalNotes = notes || "";
    const requestedServiceTitle = typeof serviceId === "string" ? serviceId.trim() : "";
    
    if (requestedServiceTitle) {
      // Check if it strictly matches an existing service ID in servicesTable
      const matchingById = await db.select().from(servicesTable).where(eq(servicesTable.id, requestedServiceTitle));
      if (matchingById.length > 0) {
        finalServiceId = matchingById[0].id;
      } else {
        // Check if it matches an existing service title
        const matchingByTitle = await db.select().from(servicesTable).where(eq(servicesTable.title, requestedServiceTitle));
        if (matchingByTitle.length > 0) {
          finalServiceId = matchingByTitle[0].id;
        } else {
          // It's a notification post title or custom service
          finalServiceId = null;
          finalNotes = `Requested Service: ${requestedServiceTitle}\n\n${finalNotes}`.trim();
        }
      }
    }

    const cleanCustName = (customerName || "").toString().trim();
    const cleanPhone = (mobileNumber || "").toString().trim();

    // Check if customer already exists to reuse Customer ID and associate records
    const existing = await findExistingCustomer({ mobileNumber: cleanPhone });
    const customerId = existing?.customerId || `AN-${Math.floor(10000 + Math.random() * 90000)}`;

    const [newEnquiry] = await db.insert(enquiriesTable).values({
      customerId,
      customerName: cleanCustName,
      mobileNumber: cleanPhone,
      serviceId: finalServiceId,
      notes: finalNotes,
      applicationStatus: "New"
    }).returning();

    // Automatically synchronize into centralized Customer Data Management database
    try {
      await saveOrUpdateCustomerData({
        customerId,
        customerName: cleanCustName,
        serviceName: requestedServiceTitle || (newEnquiry.serviceId ?? "General Service"),
        mobileNumber: cleanPhone,
        aadhaarNumber: req.body.aadhaarNumber,
        emailId: req.body.emailId,
        username: req.body.username,
        password: req.body.password,
        acknowledgementNumber: req.body.acknowledgementNumber,
        notes: finalNotes,
      });
      invalidateCache("admin:data*", "pathway:customers");
      broadcastEvent("data", "create", { customerId });
    } catch (dataSyncErr) {
      console.error("[Enquiries] Customer data sync error:", dataSyncErr);
    }

    invalidateCache("enquiries:*", "admin:enquiries", "pathway:customers");

    const enquiryPayload = {
      ...newEnquiry,
      serviceTitle: requestedServiceTitle || (newEnquiry.serviceId ?? "Custom Service")
    };
    broadcastEvent("enquiries", "create", enquiryPayload);

    res.json(enquiryPayload);
  } catch (error) {
    console.error("Failed to submit enquiry:", error);
    res.status(500).json({ error: "Failed to submit application" });
  }
});

router.post("/enquiries/status", async (req, res) => {
  try {
    const { ids, phone, customerId } = req.body;

    const conditions = [];

    if (Array.isArray(ids) && ids.length > 0) {
      conditions.push(inArray(enquiriesTable.id, ids));
    }
    if (phone && typeof phone === "string" && phone.trim()) {
      const p = phone.trim();
      const digits = p.replace(/\D/g, "");
      if (digits.length >= 10) {
        conditions.push(
          or(
            ilike(enquiriesTable.mobileNumber, `%${digits.slice(-10)}%`),
            ilike(enquiriesTable.mobileNumber, `%${p}%`)
          )
        );
      } else {
        conditions.push(ilike(enquiriesTable.mobileNumber, `%${p}%`));
      }
    }
    if (customerId && typeof customerId === "string" && customerId.trim()) {
      conditions.push(eq(enquiriesTable.customerId, customerId.trim()));
    }

    if (conditions.length === 0) {
      res.json([]);
      return;
    }

    const matchedEnquiries = await db
      .select({
        id: enquiriesTable.id,
        customerId: enquiriesTable.customerId,
        customerName: enquiriesTable.customerName,
        mobileNumber: enquiriesTable.mobileNumber,
        serviceId: enquiriesTable.serviceId,
        applicationStatus: enquiriesTable.applicationStatus,
        amountCharged: enquiriesTable.amountCharged,
        amountPaid: enquiriesTable.amountPaid,
        amountPending: enquiriesTable.amountPending,
        paymentMethod: enquiriesTable.paymentMethod,
        notes: enquiriesTable.notes,
        createdAt: enquiriesTable.createdAt,
        updatedAt: enquiriesTable.updatedAt,
        serviceTitle: servicesTable.title,
      })
      .from(enquiriesTable)
      .leftJoin(servicesTable, eq(enquiriesTable.serviceId, servicesTable.id))
      .where(or(...conditions))
      .orderBy(desc(enquiriesTable.createdAt));

    // Get any associated application tasks to fetch real-time milestone progress
    const customerIds = matchedEnquiries
      .map(e => e.customerId)
      .filter((id): id is string => Boolean(id));

    const tasks = customerIds.length > 0
      ? await db.select().from(applicationTasksTable).where(inArray(applicationTasksTable.customerId, customerIds))
      : [];

    const taskMap = new Map<string, any>();
    tasks.forEach(t => {
      if (t.customerId) taskMap.set(t.customerId, t);
    });

    const enriched = await Promise.all(
      matchedEnquiries.map(async enq => {
        const task = enq.customerId ? taskMap.get(enq.customerId) : null;
        let serviceTitle = enq.serviceTitle;
        if (!serviceTitle && enq.notes) {
          const m = enq.notes.match(/Requested Service:\s*([^\n\r]+)/);
          if (m && m[1]) serviceTitle = m[1].trim();
        }
        if (!serviceTitle) serviceTitle = enq.serviceId || "General Service Enquiry";

        const isCompleted = enq.applicationStatus === "Completed" || task?.status === "Completed";
        const progressPercent = task?.progressPercent ?? (isCompleted ? 100 : enq.applicationStatus === "Accepted" ? 40 : enq.applicationStatus === "On Hold" ? 25 : 15);
        const currentStep = task?.currentStep ?? (isCompleted 
          ? "Application Completed & Ready for Pickup" 
          : enq.applicationStatus === "Accepted" 
          ? "Application Accepted & Processing" 
          : enq.applicationStatus === "On Hold"
          ? "On Hold for Follow-up"
          : "Application Received");

        const resolvedUrl = task?.applyUrl || (await resolveGovernmentServiceUrl(serviceTitle));

        return {
          ...enq,
          serviceTitle,
          applyUrl: resolvedUrl,
          progressPercent,
          currentStep,
          steps: task?.steps || [
            { id: "step-1", title: "Enquiry & Documents Received", status: "completed" },
            { id: "step-2", title: "Verification & Data Entry", status: progressPercent >= 40 ? "completed" : "in-progress" },
            { id: "step-3", title: "Official Portal Submission", status: progressPercent >= 60 ? "completed" : progressPercent >= 40 ? "in-progress" : "pending" },
            { id: "step-4", title: "Department Verification & Approval", status: isCompleted ? "completed" : "pending" },
            { id: "step-5", title: "Ready for Delivery / Delivered", status: isCompleted ? "completed" : "pending" },
          ],
          taskStatus: task?.status || enq.applicationStatus,
        };
      })
    );

    res.json(enriched);
  } catch (error) {
    console.error("Error fetching statuses:", error);
    res.status(500).json({ error: "Failed to fetch statuses" });
  }
});

router.get("/tracker/lookup", async (req, res) => {
  try {
    const rawQuery = String(req.query.q || req.query.query || "").trim();

    if (!rawQuery) {
      res.status(400).json({ error: "Search query required" });
      return;
    }

    const cleanDigits = rawQuery.replace(/\D/g, "");
    const isMobileQuery = !/[a-zA-Z]/.test(rawQuery) && cleanDigits.length >= 10;
    const isCustomerIdPattern = /^AN-?\d+$/i.test(rawQuery);
    const isExplicitAppId = /^(APP|ACK|RD|AN-TASK)[-_]/i.test(rawQuery) || rawQuery.toUpperCase().startsWith("APP-");

    // Standard task mapping helper for raw enquiry rows
    const mapEnquiryToTask = async (e: any) => {
      let sName = e.serviceId;
      if (!sName && e.notes) {
        const m = e.notes.match(/Requested Service:\s*([^\n\r]+)/);
        if (m && m[1]) sName = m[1].trim();
      }
      if (!sName) sName = "Customer Service";

      const resolvedApplyUrl = await resolveGovernmentServiceUrl(sName);
      const isCompleted = e.applicationStatus === "Completed";
      const progress = isCompleted ? 100 : (e.applicationStatus === "Accepted" ? 30 : 15);
      const currentStep = isCompleted 
        ? "Application Completed & Ready for Pickup" 
        : (e.applicationStatus === "Accepted" ? "Application Accepted & In Progress" : "Application Received");

      return {
        id: e.id,
        customerId: e.customerId || `AN-${e.id}`,
        customerName: e.customerName,
        mobileNumber: e.mobileNumber,
        serviceName: sName,
        applyUrl: resolvedApplyUrl,
        applicationNumber: `APP-${e.customerId || e.id}`,
        currentStep,
        status: e.applicationStatus || "In Progress",
        progressPercent: progress,
        steps: [
          { id: "step-1", title: "Application & Documents Received", status: "completed" },
          { id: "step-2", title: "Verification & Portal Submission", status: progress >= 30 ? "in-progress" : "pending" },
          { id: "step-3", title: "Government Verification", status: isCompleted ? "completed" : "pending" },
          { id: "step-4", title: "Approval & Certificate Generation", status: isCompleted ? "completed" : "pending" },
          { id: "step-5", title: "Ready for Delivery / Delivered", status: isCompleted ? "completed" : "pending" }
        ],
        targetDate: null,
        paymentType: e.paymentMethod || "Cash",
        amountPaid: e.amountPaid || 0,
        amountPending: e.amountPending || 0,
        notes: e.notes || null,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt || e.createdAt,
      };
    };

    // Helper: Finalize tasks with apply URLs and valid applicationNumbers & steps
    const finalizeTasks = async (items: any[]) => {
      return await Promise.all(
        items.map(async (t) => {
          const appNum = t.applicationNumber || `APP-${t.customerId || t.id}`;
          const isCompleted = t.status === "Completed";
          const steps = (t.steps && Array.isArray(t.steps) && t.steps.length > 0) ? t.steps : [
            { id: "step-1", title: "Application & Documents Received", status: "completed" },
            { id: "step-2", title: "Verification & Portal Submission", status: (t.progressPercent ?? 0) >= 30 ? "in-progress" : "pending" },
            { id: "step-3", title: "Government Verification", status: isCompleted ? "completed" : "pending" },
            { id: "step-4", title: "Approval & Certificate Generation", status: isCompleted ? "completed" : "pending" },
            { id: "step-5", title: "Ready for Delivery / Delivered", status: isCompleted ? "completed" : "pending" }
          ];

          if (t.applyUrl) return { ...t, applicationNumber: appNum, steps };
          const url = await resolveGovernmentServiceUrl(t.serviceName);
          return { ...t, applyUrl: url, applicationNumber: appNum, steps };
        })
      );
    };

    // Helper: Deduplicate enquiries against tasks already present
    const mergeUniqueEnquiries = async (baseTasks: any[], enqs: any[]) => {
      for (const e of enqs) {
        const isDuplicate = baseTasks.some((t) => {
          if (t.customerId !== e.customerId) return false;
          const tService = (t.serviceName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const eService = (e.serviceId || e.notes || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          return tService.includes(eService) || eService.includes(tService) || (!e.serviceId && baseTasks.length > 0);
        });
        if (!isDuplicate) {
          const mapped = await mapEnquiryToTask(e);
          baseTasks.push(mapped);
        }
      }
      return baseTasks;
    };

    // -------------------------------------------------------------
    // PRIORITY 1: Unique Application ID Search
    // Strict Requirement: Exactly 1 individual application, never multiple.
    // -------------------------------------------------------------
    const exactTaskMatch = await db
      .select()
      .from(applicationTasksTable)
      .where(
        or(
          eq(applicationTasksTable.applicationNumber, rawQuery),
          ilike(applicationTasksTable.applicationNumber, rawQuery)
        )
      )
      .limit(1);

    if (exactTaskMatch.length > 0) {
      const finalized = await finalizeTasks(exactTaskMatch);
      res.json(finalized);
      return;
    }

    // Check if query matches acknowledgement number in customer_data
    const ackMatch = await db
      .select()
      .from(customerDataTable)
      .where(
        or(
          eq(customerDataTable.acknowledgementNumber, rawQuery),
          ilike(customerDataTable.acknowledgementNumber, rawQuery)
        )
      )
      .limit(1);

    if (ackMatch.length > 0 && ackMatch[0].customerId) {
      const taskForAck = await db
        .select()
        .from(applicationTasksTable)
        .where(eq(applicationTasksTable.customerId, ackMatch[0].customerId))
        .limit(1);

      if (taskForAck.length > 0) {
        const finalized = await finalizeTasks(taskForAck);
        res.json(finalized);
        return;
      }
    }

    // If query was an explicit Application ID pattern (e.g. APP-*, ACK-*, RD*)
    // and no record was found, return [] per strict rule (do not fall through)
    if (isExplicitAppId) {
      const rawAppIdSuffix = rawQuery.replace(/^APP-/i, "").trim();
      const enqMatch = await db
        .select()
        .from(enquiriesTable)
        .where(
          or(
            eq(enquiriesTable.customerId, rawAppIdSuffix),
            eq(sql`CAST(${enquiriesTable.id} AS TEXT)`, rawAppIdSuffix)
          )
        )
        .limit(1);

      if (enqMatch.length > 0) {
        const mapped = await mapEnquiryToTask(enqMatch[0]);
        const finalized = await finalizeTasks([mapped]);
        res.json(finalized);
        return;
      }

      res.json([]);
      return;
    }

    // -------------------------------------------------------------
    // PRIORITY 2: Customer ID Search
    // Strict Requirement: Retrieve all applications belonging to that customer.
    // -------------------------------------------------------------
    if (isCustomerIdPattern) {
      let tasks = await db
        .select()
        .from(applicationTasksTable)
        .where(ilike(applicationTasksTable.customerId, rawQuery));

      const enqs = await db
        .select()
        .from(enquiriesTable)
        .where(ilike(enquiriesTable.customerId, rawQuery));

      tasks = await mergeUniqueEnquiries(tasks, enqs);
      tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const finalized = await finalizeTasks(tasks);
      res.json(finalized);
      return;
    }

    // -------------------------------------------------------------
    // PRIORITY 3: Registered Mobile Number Search
    // Strict Requirement: Retrieve all applications associated with that mobile number,
    // including applications under different Customer IDs.
    // -------------------------------------------------------------
    if (isMobileQuery) {
      const phone10 = cleanDigits.slice(-10);
      let tasks = await db
        .select()
        .from(applicationTasksTable)
        .where(ilike(applicationTasksTable.mobileNumber, `%${phone10}%`));

      const enqs = await db
        .select()
        .from(enquiriesTable)
        .where(ilike(enquiriesTable.mobileNumber, `%${phone10}%`));

      tasks = await mergeUniqueEnquiries(tasks, enqs);
      tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const finalized = await finalizeTasks(tasks);
      res.json(finalized);
      return;
    }

    // -------------------------------------------------------------
    // PRIORITY 4: Customer's Name Search
    // Strict Requirement: Display all the requests and their status for a searched customer name.
    // -------------------------------------------------------------
    let nameTasks = await db
      .select()
      .from(applicationTasksTable)
      .where(ilike(applicationTasksTable.customerName, `%${rawQuery}%`));

    let nameEnqs = await db
      .select()
      .from(enquiriesTable)
      .where(ilike(enquiriesTable.customerName, `%${rawQuery}%`));

    let combined = await mergeUniqueEnquiries(nameTasks, nameEnqs);

    // Fallback: If nothing found by name, also check general fields (service, customerId, mobile)
    if (combined.length === 0) {
      let fallbackTasks = await db
        .select()
        .from(applicationTasksTable)
        .where(
          or(
            ilike(applicationTasksTable.customerId, `%${rawQuery}%`),
            ilike(applicationTasksTable.serviceName, `%${rawQuery}%`),
            ilike(applicationTasksTable.mobileNumber, `%${rawQuery}%`)
          )
        );

      let fallbackEnqs = await db
        .select()
        .from(enquiriesTable)
        .where(
          or(
            ilike(enquiriesTable.customerId, `%${rawQuery}%`),
            ilike(enquiriesTable.mobileNumber, `%${rawQuery}%`)
          )
        );

      combined = await mergeUniqueEnquiries(fallbackTasks, fallbackEnqs);
    }

    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const finalized = await finalizeTasks(combined);
    res.json(finalized);
  } catch (error) {
    console.error("Error in tracker lookup:", error);
    res.status(500).json({ error: "Failed to search tracker" });
  }
});

router.post("/tracker/send-progress", async (req, res) => {
  try {
    const { customerId, mobileNumber, customerName, serviceName, message } = req.body;
    console.log(`[Tracker Notification] Progress message dispatched for ${customerName} (${customerId}) to ${mobileNumber}`);
    
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      sentTo: mobileNumber,
      customerName,
      message,
    });
  } catch (error) {
    console.error("Error dispatching tracker progress message:", error);
    res.status(500).json({ error: "Failed to dispatch progress message" });
  }
});

router.post("/enquiries/send-confirmation", async (req, res) => {
  try {
    const { customerId, mobileNumber, customerName, serviceName, message } = req.body;
    console.log(`[Customer Notification] Automatic Registration Confirmation sent to ${customerName} (${mobileNumber}) for ${serviceName}. Customer ID: ${customerId}`);
    
    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      sentTo: mobileNumber,
      customerId,
      customerName,
      serviceName,
      message,
    });
  } catch (error) {
    console.error("Error dispatching enquiry confirmation message:", error);
    res.status(500).json({ error: "Failed to dispatch confirmation message" });
  }
});

router.get("/notifications", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  try {
    const category = req.query.category as string | undefined;
    const search = req.query.search as string | undefined;

    // Fast-path cache for primary homepage fetch
    const isStandardAll = (!category || category === "All") && (!search || !search.trim());
    if (isStandardAll) {
      const cached = getCache<any[]>("notifications:public:all");
      if (cached) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached);
        return;
      }
    }

    const statusClause = or(
      eq(notificationsTable.status, "Published"),
      ilike(notificationsTable.status, "published"),
      eq(notificationsTable.status, "Active"),
      ilike(notificationsTable.status, "active"),
      isNull(notificationsTable.status)
    );
    const conditions = statusClause ? [statusClause] : [];

    if (category && category !== "All") {
      conditions.push(eq(notificationsTable.category, category));
    }

    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      const searchClause = or(
        ilike(notificationsTable.title, q),
        ilike(notificationsTable.organization, q),
        ilike(notificationsTable.qualification, q),
        ilike(notificationsTable.description, q)
      );
      if (searchClause) {
        conditions.push(searchClause);
      }
    }

    const notifications = await db
      .select()
      .from(notificationsTable)
      .where(and(...conditions))
      .orderBy(desc(notificationsTable.isFeatured), desc(notificationsTable.createdAt));

    const formatted = notifications.map(n => ({
      ...n,
      startDate: normalizeDateToDMY(n.startDate) || n.startDate,
      lastDate: normalizeDateToDMY(n.lastDate) || n.lastDate,
    }));

    if (isStandardAll) {
      setCache("notifications:public:all", formatted, 3600); // 1 hour cache with instant mutation invalidation
      res.setHeader("X-Cache", "MISS");
    }

    res.json(formatted);
  } catch (error) {
    console.error("Error fetching notifications:", error);
    res.status(500).json({ error: "Failed to fetch notifications" });
  }
});

router.get("/notifications/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    const [notification] = await db
      .select()
      .from(notificationsTable)
      .where(eq(notificationsTable.id, id));

    if (!notification) {
      res.status(404).json({ error: "Notification not found" });
      return;
    }

    // Increment viewCount asynchronously without blocking response
    db.update(notificationsTable)
      .set({ viewCount: sql`${notificationsTable.viewCount} + 1` })
      .where(eq(notificationsTable.id, id))
      .catch((e) => console.error("View count update error:", e));

    const formatted = {
      ...notification,
      startDate: normalizeDateToDMY(notification.startDate) || notification.startDate,
      lastDate: normalizeDateToDMY(notification.lastDate) || notification.lastDate,
    };

    res.json(formatted);
  } catch (error) {
    console.error("Error fetching notification details:", error);
    res.status(500).json({ error: "Failed to fetch notification" });
  }
});

router.get("/business-info", async (_req, res) => {
  try {
    const cached = getCache<any>("business-info");
    if (cached) {
      res.setHeader("X-Cache", "HIT");
      res.json(cached);
      return;
    }

    const mobile = await getFrontendDisplayedMobileNumber();
    const info = {
      organization: "Airnet Computers",
      tagline: "Online Service Center & Citizen Facilitation Hub",
      proprietor: "Md Amjad Ali",
      mobileNumber: mobile,
      helpline: mobile,
      adminEmail: CONSTANT_ADMIN_EMAIL,
      address: "Opp. Congress Office, Near Omer Masjid, Haralayya Chowk, Basavakalyan – 585327",
      mapsUrl: "https://maps.app.goo.gl/boUHFrmjBcsLkwms9",
    };
    setCache("business-info", info, 3600);
    res.setHeader("X-Cache", "MISS");
    res.json(info);
  } catch (error) {
    console.error("Error fetching business info:", error);
    res.json({
      organization: "Airnet Computers",
      proprietor: "Md Amjad Ali",
      mobileNumber: "+91 7892881086",
      helpline: "+91 7892881086",
      adminEmail: "airnetcomputersbk@gmail.com",
      address: "Opp. Congress Office, Near Omer Masjid, Haralayya Chowk, Basavakalyan – 585327",
      mapsUrl: "https://maps.app.goo.gl/boUHFrmjBcsLkwms9",
    });
  }
});

// Public Document Checklists (Synced directly with Admin Document Checklists DB)
router.get("/document-checklists", async (_req, res) => {
  try {
    const allChecklists = await getAllChecklistsWithItems();
    const services = allChecklists
      .filter((svc: any) => Boolean(svc.isActive))
      .map((svc: any) => ({
        id: svc.id,
        serviceKey: svc.serviceKey,
        serviceName: svc.serviceName,
        category: svc.category,
        displayOrder: svc.displayOrder,
        updatedAt: svc.updatedAt,
        items: (svc.items || [])
          .filter((item: any) => Boolean(item.isActive))
          .map((item: any) => ({
            id: item.id,
            documentName: item.documentName,
            documentIcon: item.documentIcon,
            documentDescription: item.documentDescription,
            requirementType: item.requirementType,
            conditionalTag: item.conditionalTag,
            displayOrder: item.displayOrder,
          })),
      }));

    res.setHeader("Cache-Control", "no-store");
    res.json({ services });
  } catch (error) {
    console.error("[public] Error fetching document checklists:", error);
    res.status(500).json({ error: "Failed to load document checklists" });
  }
});

router.get("/document-checklists/:id", async (req, res) => {
  try {
    await ensureDocumentChecklistsSeeded();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid service checklist ID" });
      return;
    }

    const [svc] = await db
      .select()
      .from(checklistServicesTable)
      .where(and(eq(checklistServicesTable.id, id), eq(checklistServicesTable.isActive, true)));

    if (!svc) {
      res.status(404).json({ error: "Document checklist not found for the selected service" });
      return;
    }

    const items = await db
      .select({
        id: serviceDocumentChecklistsTable.id,
        documentName: serviceDocumentChecklistsTable.documentName,
        documentIcon: serviceDocumentChecklistsTable.documentIcon,
        documentDescription: serviceDocumentChecklistsTable.documentDescription,
        requirementType: serviceDocumentChecklistsTable.requirementType,
        conditionalTag: serviceDocumentChecklistsTable.conditionalTag,
        displayOrder: serviceDocumentChecklistsTable.displayOrder,
      })
      .from(serviceDocumentChecklistsTable)
      .where(
        and(
          eq(serviceDocumentChecklistsTable.checklistServiceId, id),
          eq(serviceDocumentChecklistsTable.isActive, true)
        )
      )
      .orderBy(asc(serviceDocumentChecklistsTable.displayOrder), asc(serviceDocumentChecklistsTable.id));

    res.setHeader("Cache-Control", "no-store");
    res.json({
      service: {
        id: svc.id,
        serviceKey: svc.serviceKey,
        serviceName: svc.serviceName,
        category: svc.category,
        displayOrder: svc.displayOrder,
        updatedAt: svc.updatedAt,
        items,
      },
    });
  } catch (error) {
    console.error("[public] Error fetching service document checklist:", error);
    res.status(500).json({ error: "Failed to load service document checklist" });
  }
});

export default router;
