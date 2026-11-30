import { describe, it } from "node:test";
import assert from "node:assert";

const BASE_URL = "http://localhost:5001";

async function makeRequest(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, options);
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

async function runTests() {
  console.log("=================================================");
  console.log("🧪 Running Enhanced Application Tracker Verification");
  console.log("=================================================\n");

  // Login as admin for setup / teardown / admin update testing
  const loginRes = await makeRequest("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "admin" })
  });
  assert.strictEqual(loginRes.status, 200, "Admin login must succeed");
  const adminCookie = loginRes.headers.get("set-cookie")?.split(";")[0] || "";

  let createdTaskId = null;
  try {
    // SCENARIO 1: Search using Customer ID with one application (e.g. AN-21378 - Pinku)
    console.log("1. Testing search by Customer ID (single application)...");
    const s1 = await makeRequest("/api/tracker/lookup?q=AN-21378");
    assert.strictEqual(s1.status, 200, "Search by Customer ID should return 200");
    assert.strictEqual(s1.data.length, 1, "Customer AN-21378 should have exactly 1 application");
    assert.strictEqual(s1.data[0].customerId, "AN-21378");
    assert.strictEqual(s1.data[0].customerName, "Pinku");
    console.log("✅ Passed: Customer ID single application retrieved correctly.\n");

    // SCENARIO 2: Search using Customer ID with multiple applications
    console.log("2. Testing search by Customer ID with multiple applications...");
    const task2Res = await makeRequest("/api/admin/tracker", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Cookie": adminCookie
      },
      body: JSON.stringify({
        customerId: "AN-21378",
        customerName: "Pinku",
        mobileNumber: "9863257410",
        serviceName: "Driving License (LLR / DL)",
        applicationNumber: "APP-DL-98711",
        status: "In Progress",
        progressPercent: 40,
        currentStep: "RTO Online Application Submitted",
        steps: [
          { id: "step-1", title: "Documents Uploaded", status: "completed" },
          { id: "step-2", title: "RTO Slot Booked", status: "in-progress" }
        ],
        paymentType: "UPI",
        amountPaid: 350,
        amountPending: 150
      })
    });
    assert(task2Res.status === 200 || task2Res.status === 201, "Second task created for customer AN-21378");
    createdTaskId = task2Res.data.id;

    const s2 = await makeRequest("/api/tracker/lookup?q=AN-21378");
    assert.strictEqual(s2.status, 200);
    assert.strictEqual(s2.data.length, 2, "Customer AN-21378 should now return 2 distinct applications");
    assert.strictEqual(s2.data.some(t => t.serviceName.includes("Scholarships")), true);
    assert.strictEqual(s2.data.some(t => t.serviceName.includes("Driving License")), true);
    console.log("✅ Passed: Multiple applications under single Customer ID retrieved correctly.\n");

    // SCENARIO 3: Search using unique Application ID (strict 1 exact record)
    console.log("3. Testing search by unique Application ID (APP-DL-98711)...");
    const s3 = await makeRequest("/api/tracker/lookup?q=APP-DL-98711");
    assert.strictEqual(s3.status, 200);
    assert.strictEqual(s3.data.length, 1, "Application ID search MUST return exactly 1 application");
    assert.strictEqual(s3.data[0].applicationNumber, "APP-DL-98711");
    assert.strictEqual(s3.data[0].serviceName, "Driving License (LLR / DL)");
    console.log("✅ Passed: Unique Application ID returned strictly 1 matching record.\n");

    // SCENARIO 4: Search using Mobile Number with multiple applications across same Customer ID
    console.log("4. Testing search by Mobile Number (9863257410)...");
    const s4 = await makeRequest("/api/tracker/lookup?q=9863257410");
    assert.strictEqual(s4.status, 200);
    assert(s4.data.length >= 2, "Mobile search should retrieve all applications for that number");
    console.log("✅ Passed: Mobile number returned all applications.\n");

    // SCENARIO 5: Search using Mobile Number shared across different Customer IDs (8792900246)
    console.log("5. Testing search by Mobile Number shared across different Customer IDs (8792900246)...");
    const s5 = await makeRequest("/api/tracker/lookup?q=8792900246");
    assert.strictEqual(s5.status, 200);
    const distinctCustIds = new Set(s5.data.map(t => t.customerId));
    assert(distinctCustIds.size > 1, "Should include applications across multiple distinct Customer IDs");
    console.log(`✅ Passed: Found ${s5.data.length} applications across ${distinctCustIds.size} different Customer IDs for phone 8792900246.\n`);

    // SCENARIO 6: Search using Customer's Name
    console.log("6. Testing search by Customer Name ('Reyan')...");
    const s6 = await makeRequest("/api/tracker/lookup?q=Reyan");
    assert.strictEqual(s6.status, 200);
    assert(s6.data.length >= 1, "Should find applications for customer name Reyan");
    assert.strictEqual(s6.data[0].customerName, "Reyan");
    console.log("✅ Passed: Customer Name search returned correct application.\n");

    // SCENARIO 7: Verify Admin updates automatically reflect on live tracker
    console.log("7. Testing live Admin status update propagation to tracker...");
    const updateRes = await makeRequest(`/api/admin/tracker/${createdTaskId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Cookie": adminCookie
      },
      body: JSON.stringify({
        status: "Completed",
        progressPercent: 100,
        currentStep: "License Issued & Ready for Collection",
        amountPending: 0
      })
    });
    assert.strictEqual(updateRes.status, 200);

    // Immediately query user tracker
    const s7 = await makeRequest("/api/tracker/lookup?q=APP-DL-98711");
    assert.strictEqual(s7.status, 200);
    assert.strictEqual(s7.data[0].status, "Completed", "Status must update to Completed");
    assert.strictEqual(s7.data[0].progressPercent, 100, "Progress must update to 100%");
    assert.strictEqual(s7.data[0].amountPending, 0, "Pending dues must update to 0");
    assert.strictEqual(s7.data[0].currentStep, "License Issued & Ready for Collection");
    console.log("✅ Passed: Admin update instantly reflected in public tracker.\n");

    // SCENARIO 8: Invalid / No-result search scenarios
    console.log("8. Testing invalid / non-existent search inputs...");
    const s8a = await makeRequest("/api/tracker/lookup?q=APP-NONEXISTENT-9999");
    assert.strictEqual(s8a.status, 200);
    assert.strictEqual(s8a.data.length, 0, "Non-existent App ID should return empty array");

    const s8b = await makeRequest("/api/tracker/lookup?q=UNKNOWN_PERSON_XYZ");
    assert.strictEqual(s8b.status, 200);
    assert.strictEqual(s8b.data.length, 0, "Non-existent name should return empty array");
    console.log("✅ Passed: Non-existent inputs handled cleanly with 0 results.\n");
  } finally {
    if (createdTaskId) {
      console.log("Cleaning up temporary test task id " + createdTaskId + "...");
      await makeRequest(`/api/admin/tracker/${createdTaskId}`, {
        method: "DELETE",
        headers: { "Cookie": adminCookie }
      });
      console.log("✅ Cleaned up temporary test task.\n");
    }
  }

  console.log("=================================================");
  console.log("🎉 ALL ENHANCED TRACKER TESTS PASSED WITH 100% SUCCESS!");
  console.log("=================================================");
}

runTests().catch((err) => {
  console.error("❌ Test suite failed:", err);
  process.exit(1);
});
