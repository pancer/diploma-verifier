const fs = require("fs");
const path = require("path");

const CONTRACT_NAME = "UniversityDiplomaSystem";

function main() {
  const artifactPath = path.resolve(
    __dirname,
    "..",
    "artifacts",
    "contracts",
    `${CONTRACT_NAME}.sol`,
    `${CONTRACT_NAME}.json`
  );

  const backendAbiPath = path.resolve(
    __dirname,
    "..",
    "..",
    "backend",
    "artifacts",
    "abi",
    `${CONTRACT_NAME}.json`
  );

  if (!fs.existsSync(artifactPath)) {
    throw new Error(
      `Contract artifact not found at ${artifactPath}. Run "npm run compile" in /hardhat first.`
    );
  }

  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  if (!Array.isArray(artifact.abi)) {
    throw new Error(`Artifact at ${artifactPath} does not contain a valid ABI array.`);
  }

  fs.mkdirSync(path.dirname(backendAbiPath), { recursive: true });
  fs.writeFileSync(backendAbiPath, JSON.stringify(artifact.abi, null, 2) + "\n", "utf8");

  console.log(`[ABI] Synced ${CONTRACT_NAME} ABI to ${backendAbiPath}`);
}

try {
  main();
} catch (error) {
  console.error("[ABI] Sync failed:", error.message);
  process.exitCode = 1;
}
