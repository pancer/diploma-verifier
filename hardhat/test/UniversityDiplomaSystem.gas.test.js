const { expect } = require("chai");
const { ethers } = require("hardhat");

const GAS_BUDGETS = {
  DEPLOY: 6_000_000,
  ISSUE_NEW: 1_500_000,
  ISSUE_SUPERSEDE: 1_600_000,
  INVALIDATE: 120_000,
  VALIDATE: 150_000,
  GRANT_ROLE_WITH_LOG: 120_000,
  REVOKE_ROLE_WITH_LOG: 90_000
};

function expectGasWithinBudget(label, used, budget) {
  console.log(`[GAS] ${label}: ${used} (budget: ${budget})`);
  expect(
    used,
    `${label} gas budget exceeded. used=${used}, budget=${budget}`
  ).to.be.at.most(budget);
}

async function gasUsed(txPromise) {
  const tx = await txPromise;
  const receipt = await tx.wait();
  return receipt.gasUsed.toNumber();
}

function buildIssueArgs({
  studentAddress,
  firstName = "Ana",
  lastName = "Doe",
  studentIndex = "GAS-2026-001",
  fieldOfStudy = "Computer Science",
  grades = '{"Math":10,"Blockchain":9}',
  credits = 240,
  gpa = 950,
  graduationDate = 1719705600,
  transcriptData = '{"university":"Test University","faculty":"FINKI"}',
  tokenURI = "ipfs://gas-metadata-1"
} = {}) {
  return [
    studentAddress,
    firstName,
    lastName,
    studentIndex,
    fieldOfStudy,
    grades,
    credits,
    gpa,
    graduationDate,
    transcriptData,
    tokenURI
  ];
}

describe("UniversityDiplomaSystem gas costs", function () {
  let admin;
  let studentService;
  let student;
  let other;
  let contract;

  async function deployContract() {
    const UniversityDiplomaSystem = await ethers.getContractFactory(
      "contracts/UniversityDiplomaSystem.sol:UniversityDiplomaSystem"
    );
    const deployed = await UniversityDiplomaSystem.deploy(
      admin.address,
      studentService.address
    );
    return deployed;
  }

  beforeEach(async () => {
    [admin, studentService, student, other] = await ethers.getSigners();
    contract = await deployContract();
    await contract.deployed();
  });

  it("measures deployment gas", async () => {
    const UniversityDiplomaSystem = await ethers.getContractFactory(
      "contracts/UniversityDiplomaSystem.sol:UniversityDiplomaSystem"
    );

    const deployed = await UniversityDiplomaSystem.deploy(
      admin.address,
      studentService.address
    );
    const receipt = await deployed.deployTransaction.wait();
    const deploymentGas = receipt.gasUsed.toNumber();

    expectGasWithinBudget("deploy", deploymentGas, GAS_BUDGETS.DEPLOY);
  });

  it("measures issue gas (first and superseding issue)", async () => {
    const issueFirst = gasUsed(
      contract
        .connect(studentService)
        .issueDiploma(
          ...buildIssueArgs({
            studentAddress: student.address,
            studentIndex: "GAS-ISSUE-001",
            tokenURI: "ipfs://gas-issue-1"
          })
        )
    );

    const issueSecond = async () => gasUsed(
      contract
        .connect(studentService)
        .issueDiploma(
          ...buildIssueArgs({
            studentAddress: student.address,
            studentIndex: "GAS-ISSUE-001",
            tokenURI: "ipfs://gas-issue-2",
            transcriptData: '{"updated":true}'
          })
        )
    );

    const issueNewGas = await issueFirst;
    const issueSupersedeGas = await issueSecond();

    expectGasWithinBudget("issueDiploma(new)", issueNewGas, GAS_BUDGETS.ISSUE_NEW);
    expectGasWithinBudget(
      "issueDiploma(supersede existing)",
      issueSupersedeGas,
      GAS_BUDGETS.ISSUE_SUPERSEDE
    );
  });

  it("measures invalidate and validate gas", async () => {
    await contract
      .connect(studentService)
      .issueDiploma(
        ...buildIssueArgs({
          studentAddress: student.address,
          studentIndex: "GAS-STATUS-001",
          tokenURI: "ipfs://gas-status-1"
        })
      );

    const invalidateGas = await gasUsed(
      contract.connect(admin).invalidateDiploma(1, "Gas test revoke")
    );
    const validateGas = await gasUsed(
      contract.connect(admin).validateDiploma(1)
    );

    expectGasWithinBudget(
      "invalidateDiploma",
      invalidateGas,
      GAS_BUDGETS.INVALIDATE
    );
    expectGasWithinBudget("validateDiploma", validateGas, GAS_BUDGETS.VALIDATE);
  });

  it("measures role grant and revoke gas", async () => {
    const studentServiceRole = await contract.STUDENT_SERVICE_ROLE();

    const grantGas = await gasUsed(
      contract.connect(admin).grantRoleWithLog(other.address, studentServiceRole)
    );
    const revokeGas = await gasUsed(
      contract.connect(admin).revokeRoleWithLog(other.address, studentServiceRole)
    );

    expectGasWithinBudget(
      "grantRoleWithLog",
      grantGas,
      GAS_BUDGETS.GRANT_ROLE_WITH_LOG
    );
    expectGasWithinBudget(
      "revokeRoleWithLog",
      revokeGas,
      GAS_BUDGETS.REVOKE_ROLE_WITH_LOG
    );
  });
});
