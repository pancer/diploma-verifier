process.env.PINATA_API_KEY = "test-pinata-key";
process.env.PINATA_API_SECRET = "test-pinata-secret";
process.env.FRONTEND_URL = "http://localhost:5173";

const fs = require("fs");
const net = require("net");
const path = require("path");
const request = require("supertest");
const mongoose = require("mongoose");
const { Web3 } = require("web3");
const { spawn, execFile } = require("child_process");
const { promisify } = require("util");
const { MongoMemoryServer } = require("mongodb-memory-server");

const execFileAsync = promisify(execFile);

jest.setTimeout(180000);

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

const CONTRACT_DIR = path.resolve(__dirname, "../../contract");
const HARDHAT_BIN = path.join(CONTRACT_DIR, "node_modules", ".bin", "hardhat");
const ARTIFACT_PATH_CANDIDATES = [
  path.join(
    CONTRACT_DIR,
    "artifacts",
    "contracts",
    "UniversityDiplomaSystem.sol",
    "UniversityDiplomaSystem.json"
  ),
  path.join(
    CONTRACT_DIR,
    "artifacts",
    "UniversityDiplomaSystem.sol",
    "UniversityDiplomaSystem.json"
  )
];

const HARDHAT_PRIVATE_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const STUDENT_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8".toLowerCase();

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.unref();
    server.on("error", reject);

    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "string" ? 0 : address.port;

      server.close(() => resolve(port));
    });
  });
}

async function startHardhatNode(port) {
  return new Promise((resolve, reject) => {
    const nodeProcess = spawn(
      HARDHAT_BIN,
      ["node", "--hostname", "127.0.0.1", "--port", String(port)],
      {
        cwd: CONTRACT_DIR,
        stdio: ["ignore", "pipe", "pipe"]
      }
    );

    let logs = "";

    const timeout = setTimeout(() => {
      cleanup();
      nodeProcess.kill("SIGTERM");
      reject(new Error(`Timed out waiting for Hardhat node startup. Logs:\n${logs}`));
    }, 30000);

    const handleData = (chunk) => {
      const text = chunk.toString();
      logs += text;

      if (logs.includes("Started HTTP and WebSocket JSON-RPC server at")) {
        cleanup();
        resolve(nodeProcess);
      }
    };

    const handleExit = (code) => {
      cleanup();
      reject(new Error(`Hardhat node exited before ready with code ${code}. Logs:\n${logs}`));
    };

    function cleanup() {
      clearTimeout(timeout);
      nodeProcess.stdout.off("data", handleData);
      nodeProcess.stderr.off("data", handleData);
      nodeProcess.off("exit", handleExit);
    }

    nodeProcess.stdout.on("data", handleData);
    nodeProcess.stderr.on("data", handleData);
    nodeProcess.on("exit", handleExit);
  });
}

async function stopHardhatNode(nodeProcess) {
  if (!nodeProcess || nodeProcess.exitCode !== null) {
    return;
  }

  await new Promise((resolve) => {
    const forceKillTimer = setTimeout(() => {
      nodeProcess.kill("SIGKILL");
      resolve();
    }, 5000);

    nodeProcess.once("exit", () => {
      clearTimeout(forceKillTimer);
      resolve();
    });

    nodeProcess.kill("SIGTERM");
  });
}

async function compileContracts() {
  if (!fs.existsSync(HARDHAT_BIN)) {
    throw new Error(
      `Missing Hardhat CLI at ${HARDHAT_BIN}. Run npm install in /contract before blockchain integration tests.`
    );
  }

  await execFileAsync(HARDHAT_BIN, ["compile"], {
    cwd: CONTRACT_DIR
  });

  const artifactPath = resolveArtifactPath();
  if (!artifactPath) {
    throw new Error(
      `Contract artifact not found after compile. Looked in: ${ARTIFACT_PATH_CANDIDATES.join(", ")}`
    );
  }
}

function resolveArtifactPath() {
  return ARTIFACT_PATH_CANDIDATES.find((candidate) => fs.existsSync(candidate));
}

async function deployContract(rpcUrl, artifactPath) {
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));

  const web3 = new Web3(rpcUrl);
  const deployer = web3.eth.accounts.privateKeyToAccount(HARDHAT_PRIVATE_KEY);

  web3.eth.accounts.wallet.add(deployer);
  web3.eth.defaultAccount = deployer.address;

  const contract = new web3.eth.Contract(artifact.abi);
  const deployed = await contract
    .deploy({
      data: artifact.bytecode,
      arguments: [deployer.address, deployer.address]
    })
    .send({
      from: deployer.address,
      gas: 9000000
    });

  return {
    web3,
    deployerAddress: deployer.address,
    contractAddress: deployed.options.address,
    contract: new web3.eth.Contract(artifact.abi, deployed.options.address)
  };
}

describe("Backend <-> blockchain integration", () => {
  let mongoServer;
  let hardhatNode;
  let app;
  let contract;
  let adminAddress;
  let rpcUrl;
  let artifactPath;

  let createApp;
  let connectAndSeedRoles;
  let seedDefaultRoles;
  let Diploma;
  let Role;

  let indexCounter = 0;

  function nextIndex(prefix) {
    indexCounter += 1;
    return `${prefix}-${Date.now()}-${indexCounter}`;
  }

  async function createDiploma(payload = {}) {
    const {
      studentName = "Ana",
      studentSurname = "Chain",
      index = nextIndex("INT"),
      program = "Computer Science",
      credits = "240",
      graduationDate = "2025-06-30",
      subjects = JSON.stringify({ Blockchain: 10, Security: 9 }),
      finalGrade = "9.8",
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

  beforeAll(async () => {
    await compileContracts();

    const port = await getFreePort();
    rpcUrl = `http://127.0.0.1:${port}`;
    hardhatNode = await startHardhatNode(port);

    artifactPath = resolveArtifactPath();
    const deployment = await deployContract(rpcUrl, artifactPath);
    contract = deployment.contract;
    adminAddress = deployment.deployerAddress.toLowerCase();

    process.env.BLOCKCHAIN_ENABLED = "true";
    process.env.RPC_URL = rpcUrl;
    process.env.PRIVATE_KEY = HARDHAT_PRIVATE_KEY;
    process.env.CONTRACT_ADDRESS = deployment.contractAddress;
    process.env.CONTRACT_ARTIFACT_PATH = artifactPath;
    process.env.ADMIN_ADDRESS = adminAddress;
    process.env.STUDENT_SERVICE_ADDRESS = adminAddress;

    jest.resetModules();

    ({ createApp, connectAndSeedRoles, seedDefaultRoles } = require("../app"));
    Diploma = require("../models/Diploma");
    Role = require("../models/Role");

    mongoServer = await MongoMemoryServer.create();

    const created = createApp({
      adminAddress,
      studentServiceAddress: adminAddress
    });

    app = created.app;

    await connectAndSeedRoles({
      mongoUri: mongoServer.getUri(),
      adminAddress,
      studentServiceAddress: adminAddress
    });
  });

  beforeEach(async () => {
    await Diploma.deleteMany({});
    await Role.deleteMany({});

    await seedDefaultRoles({
      adminAddress,
      studentServiceAddress: adminAddress
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();

    if (mongoServer) {
      await mongoServer.stop();
    }

    await stopHardhatNode(hardhatNode);
  });

  test("POST /api/diplomas/create mints diploma on chain and stores tx metadata", async () => {
    const index = nextIndex("CHAIN-CREATE");

    const createRes = await createDiploma({ index });

    expect(createRes.status).toBe(200);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.blockchain).toBeTruthy();
    expect(createRes.body.blockchain.txHash).toMatch(/^0x[a-fA-F0-9]+$/);

    const localTokenId = createRes.body.tokenId;
    const blockchainTokenId = String(createRes.body.blockchain.tokenId);

    const dbDiploma = await Diploma.findOne({ tokenId: localTokenId });
    expect(dbDiploma).not.toBeNull();
    expect(dbDiploma.blockchainTokenId).toBe(blockchainTokenId);

    const owner = await contract.methods.ownerOf(blockchainTokenId).call();
    expect(owner.toLowerCase()).toBe(STUDENT_ADDRESS);

    const valid = await contract.methods.isValid(blockchainTokenId).call();
    expect(valid).toBe(true);
  });

  test("POST /api/diplomas/invalidate propagates invalidation to blockchain", async () => {
    const index = nextIndex("CHAIN-INVALIDATE");
    const createRes = await createDiploma({ index });

    const localTokenId = createRes.body.tokenId;
    const blockchainTokenId = String(createRes.body.blockchain.tokenId);

    const invalidateRes = await request(app)
      .post("/api/diplomas/invalidate")
      .send({ tokenId: localTokenId, reason: "Integration revoke" });

    expect(invalidateRes.status).toBe(200);
    expect(invalidateRes.body.success).toBe(true);

    const valid = await contract.methods.isValid(blockchainTokenId).call();
    expect(valid).toBe(false);
  });

  test("POST /api/diplomas/validate propagates validation to blockchain", async () => {
    const index = nextIndex("CHAIN-VALIDATE");
    const createRes = await createDiploma({ index });

    const localTokenId = createRes.body.tokenId;
    const blockchainTokenId = String(createRes.body.blockchain.tokenId);

    await request(app)
      .post("/api/diplomas/invalidate")
      .send({ tokenId: localTokenId, reason: "Before validate" });

    let valid = await contract.methods.isValid(blockchainTokenId).call();
    expect(valid).toBe(false);

    const validateRes = await request(app)
      .post("/api/diplomas/validate")
      .send({ tokenId: localTokenId });

    expect(validateRes.status).toBe(200);
    expect(validateRes.body.success).toBe(true);

    valid = await contract.methods.isValid(blockchainTokenId).call();
    expect(valid).toBe(true);
  });

  test("issuing newer diploma for same index invalidates previous token on chain", async () => {
    const index = nextIndex("CHAIN-SAME-INDEX");

    const firstCreate = await createDiploma({ index });
    const secondCreate = await createDiploma({ index });

    expect(firstCreate.status).toBe(200);
    expect(secondCreate.status).toBe(200);

    const firstToken = String(firstCreate.body.blockchain.tokenId);
    const secondToken = String(secondCreate.body.blockchain.tokenId);

    const firstValid = await contract.methods.isValid(firstToken).call();
    const secondValid = await contract.methods.isValid(secondToken).call();

    expect(firstValid).toBe(false);
    expect(secondValid).toBe(true);
  });
});
