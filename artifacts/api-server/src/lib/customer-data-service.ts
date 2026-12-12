import { pool } from "@workspace/db";
import { encrypt, decrypt } from "./encryption";

export interface CustomerDataRecord {
  id: number;
  customerId: string;
  customerName: string;
  serviceName: string;
  mobileNumber: string;
  aadhaarNumber: string | null;
  emailId: string | null;
  username: string | null;
  encryptedPassword?: string | null;
  password?: string | null;
  maskedPassword?: string;
  hasPassword?: boolean;
  acknowledgementNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

let tableInitialized = false;

/**
 * Ensures customer_data table and indexes exist in PostgreSQL.
 */
export async function ensureCustomerDataTable(): Promise<void> {
  if (tableInitialized) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS customer_data (
        id SERIAL PRIMARY KEY,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        service_name TEXT NOT NULL,
        mobile_number TEXT NOT NULL,
        aadhaar_number TEXT,
        email_id TEXT,
        username TEXT,
        encrypted_password TEXT,
        acknowledgement_number TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_cust_data_customer_id ON customer_data (customer_id);
      CREATE INDEX IF NOT EXISTS idx_cust_data_mobile ON customer_data (mobile_number);
      CREATE INDEX IF NOT EXISTS idx_cust_data_service ON customer_data (service_name);
      CREATE INDEX IF NOT EXISTS idx_cust_data_created_at_desc ON customer_data (created_at DESC);
    `);
    tableInitialized = true;
  } catch (err) {
    console.error("[CustomerDataService] Failed to initialize customer_data table:", err);
  }
}

/**
 * Normalizes phone number to standard digits for matching
 */
function cleanPhone(phone?: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Finds existing customer across customer_data, application_tasks, enquiries, and records.
 */
export async function findExistingCustomer(params: {
  customerId?: string | null;
  mobileNumber?: string | null;
}): Promise<{
  customerId: string;
  customerName?: string;
  mobileNumber?: string;
  aadhaarNumber?: string | null;
  emailId?: string | null;
  username?: string | null;
  encryptedPassword?: string | null;
  acknowledgementNumber?: string | null;
} | null> {
  await ensureCustomerDataTable();
  const cid = (params.customerId || "").trim();
  const phone = cleanPhone(params.mobileNumber);

  // 1. Check customer_data first
  if (cid) {
    const res = await pool.query(
      `SELECT * FROM customer_data WHERE customer_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [cid]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
        aadhaarNumber: r.aadhaar_number,
        emailId: r.email_id,
        username: r.username,
        encryptedPassword: r.encrypted_password,
        acknowledgementNumber: r.acknowledgement_number,
      };
    }
  }

  if (phone) {
    const res = await pool.query(
      `SELECT * FROM customer_data WHERE mobile_number LIKE $1 ORDER BY updated_at DESC LIMIT 1`,
      [`%${phone}%`]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
        aadhaarNumber: r.aadhaar_number,
        emailId: r.email_id,
        username: r.username,
        encryptedPassword: r.encrypted_password,
        acknowledgementNumber: r.acknowledgement_number,
      };
    }
  }

  // 2. Check application_tasks
  if (cid) {
    const res = await pool.query(
      `SELECT customer_id, customer_name, mobile_number, application_number FROM application_tasks WHERE customer_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [cid]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
        acknowledgementNumber: r.application_number || null,
      };
    }
  }

  if (phone) {
    const res = await pool.query(
      `SELECT customer_id, customer_name, mobile_number, application_number FROM application_tasks WHERE mobile_number LIKE $1 ORDER BY updated_at DESC LIMIT 1`,
      [`%${phone}%`]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
        acknowledgementNumber: r.application_number || null,
      };
    }
  }

  // 3. Check enquiries
  if (phone) {
    const res = await pool.query(
      `SELECT customer_id, customer_name, mobile_number FROM enquiries WHERE mobile_number LIKE $1 ORDER BY updated_at DESC LIMIT 1`,
      [`%${phone}%`]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
      };
    }
  }

  // 4. Check records
  if (phone) {
    const res = await pool.query(
      `SELECT customer_id, customer_name, mobile_number FROM records WHERE mobile_number LIKE $1 ORDER BY created_at DESC LIMIT 1`,
      [`%${phone}%`]
    );
    if (res.rows.length > 0) {
      const r = res.rows[0];
      return {
        customerId: r.customer_id,
        customerName: r.customer_name,
        mobileNumber: r.mobile_number,
      };
    }
  }

  return null;
}

/**
 * Saves or updates customer data.
 * - Reuses existing customer information if customer exists.
 * - Does NOT overwrite previously saved information with empty values.
 * - Securely encrypts passwords with AES-256-GCM.
 */
export async function saveOrUpdateCustomerData(input: {
  customerId?: string | null;
  customerName: string;
  serviceName: string;
  mobileNumber: string;
  aadhaarNumber?: string | null;
  emailId?: string | null;
  username?: string | null;
  password?: string | null;
  acknowledgementNumber?: string | null;
  notes?: string | null;
}): Promise<CustomerDataRecord> {
  await ensureCustomerDataTable();

  const customerName = (input.customerName || "").trim();
  const serviceName = (input.serviceName || "General Service").trim();
  const mobileNumber = (input.mobileNumber || "").trim();

  // Look for existing profile to reuse customerId and non-empty attributes
  const existing = await findExistingCustomer({
    customerId: input.customerId,
    mobileNumber,
  });

  const effectiveCustomerId =
    input.customerId?.trim() ||
    existing?.customerId ||
    `AN-${Math.floor(10000 + Math.random() * 90000)}`;

  // Determine non-destructive field values
  const effectiveAadhaar =
    (input.aadhaarNumber && input.aadhaarNumber.trim()) ||
    existing?.aadhaarNumber ||
    null;

  const effectiveEmail =
    (input.emailId && input.emailId.trim()) ||
    existing?.emailId ||
    null;

  const effectiveUsername =
    (input.username && input.username.trim()) ||
    existing?.username ||
    null;

  let effectiveEncryptedPassword: string | null = null;
  if (input.password && input.password.trim()) {
    effectiveEncryptedPassword = encrypt(input.password.trim());
  } else if (existing?.encryptedPassword) {
    effectiveEncryptedPassword = existing.encryptedPassword;
  }

  const effectiveAckNo =
    (input.acknowledgementNumber && input.acknowledgementNumber.trim()) ||
    existing?.acknowledgementNumber ||
    null;

  const effectiveNotes = (input.notes && input.notes.trim()) || null;

  // Check if a row for this customer_id and service_name already exists in customer_data
  const existingRow = await pool.query(
    `SELECT id FROM customer_data WHERE customer_id = $1 AND LOWER(service_name) = LOWER($2) LIMIT 1`,
    [effectiveCustomerId, serviceName]
  );

  let recordRow: any;

  if (existingRow.rows.length > 0) {
    // Update existing service row
    const updateRes = await pool.query(
      `UPDATE customer_data
       SET customer_name = $1,
           mobile_number = $2,
           aadhaar_number = COALESCE($3, aadhaar_number),
           email_id = COALESCE($4, email_id),
           username = COALESCE($5, username),
           encrypted_password = COALESCE($6, encrypted_password),
           acknowledgement_number = COALESCE($7, acknowledgement_number),
           notes = COALESCE($8, notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $9
       RETURNING *`,
      [
        customerName,
        mobileNumber,
        effectiveAadhaar,
        effectiveEmail,
        effectiveUsername,
        effectiveEncryptedPassword,
        effectiveAckNo,
        effectiveNotes,
        existingRow.rows[0].id,
      ]
    );
    recordRow = updateRes.rows[0];
  } else {
    // Insert new service row
    const insertRes = await pool.query(
      `INSERT INTO customer_data (
         customer_id, customer_name, service_name, mobile_number,
         aadhaar_number, email_id, username, encrypted_password,
         acknowledgement_number, notes, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING *`,
      [
        effectiveCustomerId,
        customerName,
        serviceName,
        mobileNumber,
        effectiveAadhaar,
        effectiveEmail,
        effectiveUsername,
        effectiveEncryptedPassword,
        effectiveAckNo,
        effectiveNotes,
      ]
    );
    recordRow = insertRes.rows[0];
  }

  // Also back-propagate any updated optional fields to other service rows of this customer
  if (effectiveAadhaar || effectiveEmail || effectiveUsername || effectiveEncryptedPassword) {
    await pool.query(
      `UPDATE customer_data
       SET aadhaar_number = COALESCE($1, aadhaar_number),
           email_id = COALESCE($2, email_id),
           username = COALESCE($3, username),
           encrypted_password = COALESCE($4, encrypted_password)
       WHERE customer_id = $5 AND id != $6`,
      [
        effectiveAadhaar,
        effectiveEmail,
        effectiveUsername,
        effectiveEncryptedPassword,
        effectiveCustomerId,
        recordRow.id,
      ]
    ).catch(() => {});
  }

  return formatCustomerRecord(recordRow, false);
}

/**
 * Format database row into clean CustomerDataRecord.
 * Pass revealPassword = true only for authorized individual detail view or Pathway.
 */
export function formatCustomerRecord(
  row: any,
  revealPassword = false
): CustomerDataRecord {
  const encPwd = row.encrypted_password;
  const hasPwd = Boolean(encPwd && encPwd.trim());
  let plainPassword: string | null = null;
  if (hasPwd && revealPassword) {
    try {
      plainPassword = decrypt(encPwd);
    } catch {
      plainPassword = "";
    }
  }

  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    serviceName: row.service_name,
    mobileNumber: row.mobile_number,
    aadhaarNumber: row.aadhaar_number || null,
    emailId: row.email_id || null,
    username: row.username || null,
    encryptedPassword: encPwd || null,
    password: plainPassword,
    maskedPassword: hasPwd ? "••••••••" : "",
    hasPassword: hasPwd,
    acknowledgementNumber: row.acknowledgement_number || null,
    notes: row.notes || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * Lists customer data records with searching, filtering, and sorting.
 */
export async function listCustomerData(options: {
  search?: string;
  service?: string;
  sortBy?: "customerName" | "customerId" | "createdAt";
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}): Promise<{
  records: CustomerDataRecord[];
  total: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  stats?: {
    total: number;
    uniqueCustomers: number;
    withCredentials: number;
    withAck: number;
  };
  services: string[];
}> {
  await ensureCustomerDataTable();

  const search = (options.search || "").trim();
  const service = (options.service || "").trim();
  const sortBy = options.sortBy || "createdAt";
  const sortOrder = options.sortOrder === "asc" ? "ASC" : "DESC";

  let sortColumn = "created_at";
  if (sortBy === "customerName") sortColumn = "customer_name";
  else if (sortBy === "customerId") sortColumn = "customer_id";

  const conditions: string[] = [];
  const params: any[] = [];

  if (search) {
    const paramIdx = params.length + 1;
    conditions.push(`(
      customer_id ILIKE $${paramIdx} OR
      customer_name ILIKE $${paramIdx} OR
      mobile_number ILIKE $${paramIdx} OR
      service_name ILIKE $${paramIdx} OR
      COALESCE(acknowledgement_number, '') ILIKE $${paramIdx} OR
      COALESCE(aadhaar_number, '') ILIKE $${paramIdx} OR
      COALESCE(email_id, '') ILIKE $${paramIdx} OR
      COALESCE(username, '') ILIKE $${paramIdx}
    )`);
    params.push(`%${search}%`);
  }

  if (service && service !== "all" && service !== "All Services") {
    const paramIdx = params.length + 1;
    conditions.push(`service_name = $${paramIdx}`);
    params.push(service);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  // Distinct services list for filter dropdown
  const servicesRes = await pool.query(`
    SELECT DISTINCT service_name FROM customer_data ORDER BY service_name ASC
  `);
  const services = servicesRes.rows.map((r: any) => r.service_name).filter(Boolean);

  // Server-side SQL pagination when limit is supplied
  if (options.limit && options.limit > 0) {
    const limit = Math.min(Math.max(1, Math.floor(options.limit)), 200);
    const statsRes = await pool.query(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(DISTINCT customer_id)::int AS unique_customers,
        COUNT(*) FILTER (
          WHERE (encrypted_password IS NOT NULL AND BTRIM(encrypted_password) <> '')
             OR (username IS NOT NULL AND BTRIM(username) <> '')
        )::int AS with_credentials,
        COUNT(*) FILTER (
          WHERE acknowledgement_number IS NOT NULL AND BTRIM(acknowledgement_number) <> ''
        )::int AS with_ack
      FROM customer_data
      ${whereClause}
      `,
      params
    );

    const sRow = statsRes.rows[0] || {};
    const total = Number(sRow.total) || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, Math.floor(options.page || 1)), totalPages);
    const offset = (page - 1) * limit;

    const query = `
      SELECT * FROM customer_data
      ${whereClause}
      ORDER BY ${sortColumn} ${sortOrder}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    const res = await pool.query(query, [...params, limit, offset]);
    const records = res.rows.map((row: any) => formatCustomerRecord(row, false));

    return {
      records,
      total,
      page,
      limit,
      totalPages,
      stats: {
        total,
        uniqueCustomers: Number(sRow.unique_customers) || 0,
        withCredentials: Number(sRow.with_credentials) || 0,
        withAck: Number(sRow.with_ack) || 0,
      },
      services,
    };
  }

  const query = `
    SELECT * FROM customer_data
    ${whereClause}
    ORDER BY ${sortColumn} ${sortOrder}
  `;

  const res = await pool.query(query, params);
  const records = res.rows.map((row: any) => formatCustomerRecord(row, false));

  return {
    records,
    total: records.length,
    services,
  };
}

/**
 * Gets a single customer data record by ID, with decrypted password.
 */
export async function getCustomerDataById(id: number): Promise<CustomerDataRecord | null> {
  await ensureCustomerDataTable();
  const res = await pool.query(`SELECT * FROM customer_data WHERE id = $1 LIMIT 1`, [id]);
  if (res.rows.length === 0) return null;
  return formatCustomerRecord(res.rows[0], true);
}

/**
 * Gets customer data records for a specific customer ID or phone number.
 */
export async function getCustomerDataForCustomer(
  customerIdOrPhone: string
): Promise<CustomerDataRecord[]> {
  await ensureCustomerDataTable();
  const raw = customerIdOrPhone.trim();
  const phone = cleanPhone(raw);

  const res = await pool.query(
    `SELECT * FROM customer_data 
     WHERE customer_id = $1 OR mobile_number LIKE $2
     ORDER BY updated_at DESC`,
    [raw, `%${phone || raw}%`]
  );

  return res.rows.map((row: any) => formatCustomerRecord(row, true));
}

/**
 * Updates a customer data record.
 */
export async function updateCustomerData(
  id: number,
  updates: {
    customerName?: string;
    serviceName?: string;
    mobileNumber?: string;
    aadhaarNumber?: string | null;
    emailId?: string | null;
    username?: string | null;
    password?: string | null;
    acknowledgementNumber?: string | null;
    notes?: string | null;
  }
): Promise<CustomerDataRecord | null> {
  await ensureCustomerDataTable();

  const existingRes = await pool.query(`SELECT * FROM customer_data WHERE id = $1 LIMIT 1`, [id]);
  if (existingRes.rows.length === 0) return null;
  const current = existingRes.rows[0];

  const customerName = updates.customerName !== undefined ? updates.customerName.trim() : current.customer_name;
  const serviceName = updates.serviceName !== undefined ? updates.serviceName.trim() : current.service_name;
  const mobileNumber = updates.mobileNumber !== undefined ? updates.mobileNumber.trim() : current.mobile_number;
  const aadhaarNumber = updates.aadhaarNumber !== undefined ? (updates.aadhaarNumber?.trim() || null) : current.aadhaar_number;
  const emailId = updates.emailId !== undefined ? (updates.emailId?.trim() || null) : current.email_id;
  const username = updates.username !== undefined ? (updates.username?.trim() || null) : current.username;

  let encryptedPassword = current.encrypted_password;
  if (updates.password !== undefined) {
    if (updates.password && updates.password.trim()) {
      encryptedPassword = encrypt(updates.password.trim());
    } else if (updates.password === "" || updates.password === null) {
      encryptedPassword = null;
    }
  }

  const acknowledgementNumber = updates.acknowledgementNumber !== undefined ? (updates.acknowledgementNumber?.trim() || null) : current.acknowledgement_number;
  const notes = updates.notes !== undefined ? (updates.notes?.trim() || null) : current.notes;

  const res = await pool.query(
    `UPDATE customer_data
     SET customer_name = $1,
         service_name = $2,
         mobile_number = $3,
         aadhaar_number = $4,
         email_id = $5,
         username = $6,
         encrypted_password = $7,
         acknowledgement_number = $8,
         notes = $9,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $10
     RETURNING *`,
    [
      customerName,
      serviceName,
      mobileNumber,
      aadhaarNumber,
      emailId,
      username,
      encryptedPassword,
      acknowledgementNumber,
      notes,
      id,
    ]
  );

  return formatCustomerRecord(res.rows[0], true);
}

/**
 * Deletes a customer data record.
 */
export async function deleteCustomerData(id: number): Promise<boolean> {
  await ensureCustomerDataTable();
  const res = await pool.query(`DELETE FROM customer_data WHERE id = $1 RETURNING id`, [id]);
  return res.rows.length > 0;
}

/**
 * Reveals the decrypted password for a specific record.
 */
export async function revealCustomerPassword(id: number): Promise<string> {
  await ensureCustomerDataTable();
  const res = await pool.query(`SELECT encrypted_password FROM customer_data WHERE id = $1 LIMIT 1`, [id]);
  if (res.rows.length === 0 || !res.rows[0].encrypted_password) {
    return "";
  }
  try {
    return decrypt(res.rows[0].encrypted_password);
  } catch (err) {
    console.error("[CustomerDataService] Decryption failed for id:", id, err);
    return "";
  }
}
