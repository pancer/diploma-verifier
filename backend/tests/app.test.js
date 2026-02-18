process.env.PINATA_API_KEY = "test-pinata-key";
process.env.PINATA_API_SECRET = "test-pinata-secret";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.BLOCKCHAIN_ENABLED = "false";

const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

jest.mock("@pinata/sdk", () => {
  let fileCounter = 0;
  let jsonCounter = 0;

  return jest.fn().mockImplementation(() => ({
    pinFileToIPFS: jest.fn(async () => ({ IpfsHash: `QmFile${++fileCounter}` })),
    pinJSONToIPFS: jest.fn(async () => ({ IpfsHash: `QmMetadata${++jsonCounter}` }))
  }));
});

jest.mock("qrcode", () => ({
  toDataURL: jest.fn(async () => "data:image/png;base64,SGVsbG8=")
}));

jest.mock("../services/blockchain", () => ({
  enabled: false,
  issueDiploma: jest.fn(async () => ({ skipped: true })),
  validateDiploma: jest.fn(async () => null),
  invalidateDiploma: jest.fn(async () => null)
}));

const { createApp, connectAndSeedRoles, seedDefaultRoles } = require("../app");
const Diploma = require("../models/Diploma");
const Role = require("../models/Role");

const ADMIN_ADDRESS = "0x1111111111111111111111111111111111111111";
const STUDENT_SERVICE_ADDRESS = "0x2222222222222222222222222222222222222222";
const STUDENT_ADDRESS = "0x3333333333333333333333333333333333333333";

let mongoServer;
let app;

async function createDiploma(payload = {}) {
  const {
    studentName = "Ana",
    studentSurname = "Doe",
    index = "RA-2026-001",
    program = "Computer Science",
    credits = "240",
    graduationDate = "2025-06-30",
    subjects = JSON.stringify({ Mathematics: 10, Algorithms: 9 }),
    finalGrade = "9.5",
    universityName = "University Test",
    facultyName = "Engineering",
    studentAddress = STUDENT_ADDRESS
  } = payload;

  return request(app)
    .post("/api/diplomas/create")
    .field("studentName", studentName)
    .field("studentSurname", studentSurname)
    .field("index", index)
    .field("program", program)
    .field("credits", credits)
    .field("graduationDate", graduationDate)
    .field("subjects", subjects)
    .field("finalGrade", finalGrade)
    .field("universityName", universityName)
    .field("facultyName", facultyName)
    .field("studentAddress", studentAddress)
    .attach("pdf", Buffer.from("fake-pdf-content"), "diploma.pdf");
}

describe("Backend API baseline behavior", () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();

    const created = createApp({
      adminAddress: ADMIN_ADDRESS,
      studentServiceAddress: STUDENT_SERVICE_ADDRESS
    });
    app = created.app;

    await connectAndSeedRoles({
      mongoUri: mongoServer.getUri(),
      adminAddress: ADMIN_ADDRESS,
      studentServiceAddress: STUDENT_SERVICE_ADDRESS
    });
  });

  beforeEach(async () => {
    await Diploma.deleteMany({});
    await Role.deleteMany({});
    await seedDefaultRoles({
      adminAddress: ADMIN_ADDRESS,
      studentServiceAddress: STUDENT_SERVICE_ADDRESS
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  test("GET /api/roles/:address returns hardcoded ADMIN role", async () => {
    const res = await request(app).get(`/api/roles/${ADMIN_ADDRESS.toUpperCase()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ role: "ADMIN" });
  });

  test("POST /api/roles/assign assigns and returns role", async () => {
    const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    const assignRes = await request(app)
      .post("/api/roles/assign")
      .send({ address, role: "STUDENT_SERVICE" });

    expect(assignRes.status).toBe(200);
    expect(assignRes.body.success).toBe(true);
    expect(assignRes.body.role).toBe("STUDENT_SERVICE");

    const roleRes = await request(app).get(`/api/roles/${address}`);
    expect(roleRes.status).toBe(200);
    expect(roleRes.body.role).toBe("STUDENT_SERVICE");
  });

  test("POST /api/diplomas/create returns 400 when PDF is missing", async () => {
    const res = await request(app)
      .post("/api/diplomas/create")
      .field("studentName", "Ana")
      .field("studentSurname", "Doe")
      .field("index", "RA-2026-010");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/PDF file is required/i);
  });

  test("POST /api/diplomas/create creates a diploma and exposes it via lookup endpoints", async () => {
    const createRes = await createDiploma({ index: "RA-2026-011" });

    expect(createRes.status).toBe(200);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.tokenId).toBe("1");

    const dbDiploma = await Diploma.findOne({ tokenId: "1" });
    expect(dbDiploma).not.toBeNull();
    expect(dbDiploma.valid).toBe(true);
    expect(dbDiploma.index).toBe("RA-2026-011");

    const byTokenRes = await request(app).get("/api/diplomas/1");
    expect(byTokenRes.status).toBe(200);
    expect(byTokenRes.body.tokenId).toBe("1");
    expect(byTokenRes.body.pdfUrl).toContain("https://gateway.pinata.cloud/ipfs/");

    const byIndexRes = await request(app).get("/api/diplomas/by-index/RA-2026-011");
    expect(byIndexRes.status).toBe(200);
    expect(byIndexRes.body).toHaveLength(1);

    const validByIndexRes = await request(app).get("/api/diplomas/valid-by-index/RA-2026-011");
    expect(validByIndexRes.status).toBe(200);
    expect(validByIndexRes.body.tokenId).toBe("1");

    const byAddressRes = await request(app).get(`/api/diplomas/by-address/${STUDENT_ADDRESS.toUpperCase()}`);
    expect(byAddressRes.status).toBe(200);
    expect(byAddressRes.body).toHaveLength(1);
    expect(byAddressRes.body[0].tokenId).toBe("1");
  });

  test("creating a new diploma with same index invalidates previous valid diploma", async () => {
    const firstCreate = await createDiploma({ index: "RA-2026-012" });
    const secondCreate = await createDiploma({ index: "RA-2026-012" });

    expect(firstCreate.status).toBe(200);
    expect(secondCreate.status).toBe(200);
    expect(secondCreate.body.tokenId).toBe("2");

    const first = await Diploma.findOne({ tokenId: "1" });
    const second = await Diploma.findOne({ tokenId: "2" });

    expect(first.valid).toBe(false);
    expect(second.valid).toBe(true);

    const validByIndexRes = await request(app).get("/api/diplomas/valid-by-index/RA-2026-012");
    expect(validByIndexRes.status).toBe(200);
    expect(validByIndexRes.body.tokenId).toBe("2");
  });

  test("POST /api/diplomas/validate sets target valid and invalidates peers with same index", async () => {
    await createDiploma({ index: "RA-2026-013" });
    await createDiploma({ index: "RA-2026-013" });

    const validateRes = await request(app)
      .post("/api/diplomas/validate")
      .send({ tokenId: "1" });

    expect(validateRes.status).toBe(200);
    expect(validateRes.body.success).toBe(true);

    const first = await Diploma.findOne({ tokenId: "1" });
    const second = await Diploma.findOne({ tokenId: "2" });

    expect(first.valid).toBe(true);
    expect(second.valid).toBe(false);
  });

  test("POST /api/diplomas/invalidate marks diploma invalid", async () => {
    await createDiploma({ index: "RA-2026-014" });

    const invalidateRes = await request(app)
      .post("/api/diplomas/invalidate")
      .send({ tokenId: "1", reason: "Revoked" });

    expect(invalidateRes.status).toBe(200);
    expect(invalidateRes.body.success).toBe(true);

    const diploma = await Diploma.findOne({ tokenId: "1" });
    expect(diploma.valid).toBe(false);

    const validByIndexRes = await request(app).get("/api/diplomas/valid-by-index/RA-2026-014");
    expect(validByIndexRes.status).toBe(404);
  });

  test("DELETE /api/diplomas/:tokenId deletes diploma", async () => {
    await createDiploma({ index: "RA-2026-015" });

    const deleteRes = await request(app).delete("/api/diplomas/1");
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);

    const byTokenRes = await request(app).get("/api/diplomas/1");
    expect(byTokenRes.status).toBe(404);
  });
});
