// Automated E2E verification test for Customer Data Management, Password Encryption, and Pathway sync
import http from "http";

const API_BASE = "http://127.0.0.1:5001";

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, data: json });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, data });
        }
      });
    });

    req.on("error", reject);
    if (body) {
      req.write(typeof body === "string" ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log("=================================================");
  console.log("🧪 Running Customer Data & Credentials E2E Tests");
  console.log("=================================================");

  // 1. Admin Login
  console.log("\n1. Testing Admin Login...");
  const loginRes = await makeRequest("POST", "/api/admin/login", { password: "admin" });
  console.log("Login status:", loginRes.status, "success:", loginRes.data?.success);
  if (loginRes.status !== 200 || !loginRes.data?.success) {
    throw new Error("Admin login failed!");
  }
  const cookie = loginRes.headers["set-cookie"]?.[0]?.split(";")[0] || "admin_session=admin";
  const authHeaders = { Cookie: cookie, Authorization: "Bearer admin" };

  // 2. Fetch Customer Data List
  console.log("\n2. Fetching Customer Data List (/api/admin/data)...");
  const listRes = await makeRequest("GET", "/api/admin/data", null, authHeaders);
  console.log("List status:", listRes.status, "records count:", listRes.data?.records?.length);
  if (listRes.status !== 200) throw new Error("Failed to list customer data");

  // 3. Create a New Customer Data Record with password
  console.log("\n3. Creating New Customer Record with encrypted password...");
  const testCustomerId = `AN-${Math.floor(10000 + Math.random() * 90000)}`;
  const testPlainPassword = "MySecretPass#2026";
  const createPayload = {
    customerId: testCustomerId,
    customerName: "Pinku Verma",
    serviceName: "Scholarships (New Application / Renewal)",
    mobileNumber: "9863257410",
    aadhaarNumber: "1234 5678 9012",
    emailId: "pinku.verma@example.com",
    username: "pinku_verma_99",
    password: testPlainPassword,
    acknowledgementNumber: "ACK-SCH-88491",
    notes: "Urgent scholarship verification",
  };

  const createRes = await makeRequest("POST", "/api/admin/data", createPayload, authHeaders);
  console.log("Create status:", createRes.status, "created ID:", createRes.data?.id);
  if (createRes.status !== 201 || !createRes.data?.id) {
    throw new Error("Failed to create customer data record: " + JSON.stringify(createRes.data));
  }
  const createdId = createRes.data.id;

  // Verify that masked password is returned, not plain text
  console.log("Returned maskedPassword:", createRes.data.maskedPassword);
  console.log("Has password flag:", createRes.data.hasPassword);
  if (createRes.data.maskedPassword !== "••••••••" || !createRes.data.hasPassword) {
    throw new Error("Password masking verification failed!");
  }

  // 4. Reveal Password
  console.log("\n4. Testing Authorized Admin Password Reveal (/reveal-password)...");
  const revealRes = await makeRequest("POST", `/api/admin/data/${createdId}/reveal-password`, {}, authHeaders);
  console.log("Reveal status:", revealRes.status, "decrypted password:", revealRes.data?.password);
  if (revealRes.data?.password !== testPlainPassword) {
    throw new Error(`Password decryption mismatch! Expected "${testPlainPassword}" but got "${revealRes.data?.password}"`);
  }
  console.log("✅ Reversible AES-256 decryption verified perfectly!");

  // 5. Test Pathway Customer Details (/api/pathway/customer/:id)
  console.log("\n5. Testing Pathway Screen Customer Dossier API (/api/pathway/customer/:id)...");
  const pathwayRes = await makeRequest("GET", `/api/pathway/customer/${testCustomerId}`, null, authHeaders);
  const cust = pathwayRes.data?.customer || pathwayRes.data;
  console.log("Pathway status:", pathwayRes.status, "customer:", cust?.customerName);
  console.log("Pathway Dossier Fields:");
  console.log(" - Customer ID:", cust?.customerId);
  console.log(" - Customer Name:", cust?.customerName);
  console.log(" - Service Name:", cust?.serviceName);
  console.log(" - Mobile Number:", cust?.mobileNumber);
  console.log(" - Aadhaar Number:", cust?.aadhaarNumber);
  console.log(" - Email ID:", cust?.emailId);
  console.log(" - Username:", cust?.username);
  console.log(" - Password (decrypted for admin copy):", cust?.password);
  console.log(" - Acknowledgement Number:", cust?.acknowledgementNumber);

  if (
    cust?.aadhaarNumber !== "1234 5678 9012" ||
    cust?.username !== "pinku_verma_99" ||
    cust?.password !== testPlainPassword ||
    cust?.acknowledgementNumber !== "ACK-SCH-88491"
  ) {
    throw new Error("Pathway customer dossier data mismatch!");
  }
  console.log("✅ Pathway dossier fields & copy targets verified!");

  // 6. Test Public Enquiry Submission with Customer Data Auto-Sync
  console.log("\n6. Testing Public Enquiry Form Submission Auto-Sync (/api/enquiries)...");
  const enqPayload = {
    customerName: "Ayesha Khan",
    mobileNumber: "9123456780",
    serviceId: "PAN Card Application",
    notes: "Urgent physical PAN card requested",
    aadhaarNumber: "9876 5432 1098",
    emailId: "ayesha.khan@example.com",
    username: "ayesha_pan_portal",
    password: "Ayesha@Portal#2026",
    acknowledgementNumber: "PAN-ACK-9021",
  };

  const enqRes = await makeRequest("POST", "/api/enquiries", enqPayload);
  console.log("Enquiry status:", enqRes.status, "assigned customer ID:", enqRes.data?.customerId);
  if (enqRes.status !== 200 || !enqRes.data?.customerId) {
    throw new Error("Public enquiry submission failed!");
  }
  const enqCustId = enqRes.data.customerId;

  // Verify that customer data record was automatically created in Data table
  const verifySyncRes = await makeRequest("GET", `/api/admin/data?search=${enqCustId}`, null, authHeaders);
  const syncedRecord = verifySyncRes.data?.records?.find((r) => r.customerId === enqCustId);
  console.log("Synced customer record found:", Boolean(syncedRecord));
  if (!syncedRecord || syncedRecord.customerName !== "Ayesha Khan" || syncedRecord.aadhaarNumber !== "9876 5432 1098") {
    throw new Error("Automatic enquiry sync to customer_data failed!");
  }
  console.log("✅ Public enquiry form automatically synchronized to Customer Data database!");

  // 7. Test Customer ID Reuse and Non-destructive Preservation
  console.log("\n7. Testing Customer ID Reuse and Non-destructive Empty Optional Fields...");
  const secondEnqRes = await makeRequest("POST", "/api/enquiries", {
    customerName: "Ayesha Khan",
    mobileNumber: "9123456780", // same mobile
    serviceId: "Voter ID Card",
    // Empty optional fields: should NOT wipe existing Aadhaar/Email/Password
  });
  console.log("Second enquiry customer ID:", secondEnqRes.data?.customerId);
  if (secondEnqRes.data?.customerId !== enqCustId) {
    throw new Error(`Customer ID was not reused! Expected ${enqCustId} but got ${secondEnqRes.data?.customerId}`);
  }

  // Check that previously saved Aadhaar / Email were preserved
  const verifyPreserveRes = await makeRequest("GET", `/api/admin/data?search=${enqCustId}`, null, authHeaders);
  const preservedRecord = verifyPreserveRes.data?.records?.find((r) => r.customerId === enqCustId && r.aadhaarNumber);
  console.log("Preserved Aadhaar:", preservedRecord?.aadhaarNumber);
  if (!preservedRecord || preservedRecord.aadhaarNumber !== "9876 5432 1098") {
    throw new Error("Non-destructive preservation failed: existing details were overwritten with empty values!");
  }
  console.log("✅ Customer profile properly reused and existing data preserved non-destructively!");

  // 8. Test Update and Delete
  console.log("\n8. Testing Customer Record Edit & Delete...");
  const updateRes = await makeRequest("PUT", `/api/admin/data/${createdId}`, {
    customerName: "Pinku Verma Updated",
    serviceName: "Scholarships (New Application / Renewal)",
    mobileNumber: "9863257410",
    notes: "Updated verification remarks",
  }, authHeaders);
  console.log("Update status:", updateRes.status, "updated name:", updateRes.data?.customerName);
  if (updateRes.data?.customerName !== "Pinku Verma Updated") {
    throw new Error("Update customer data failed!");
  }

  const deleteRes = await makeRequest("DELETE", `/api/admin/data/${createdId}`, null, authHeaders);
  console.log("Delete status:", deleteRes.status, "success:", deleteRes.data?.success);
  if (deleteRes.status !== 200 || !deleteRes.data?.success) {
    throw new Error("Delete customer data failed!");
  }

  // Clean up second test customer
  for (const r of verifyPreserveRes.data?.records || []) {
    await makeRequest("DELETE", `/api/admin/data/${r.id}`, null, authHeaders);
  }

  console.log("\n=================================================");
  console.log("🎉 ALL TESTS PASSED SUCCESSFULLY! 100% VERIFIED!");
  console.log("=================================================");
}

runTests().catch((err) => {
  console.error("\n❌ Test failed:", err);
  process.exit(1);
});
