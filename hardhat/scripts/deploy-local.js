const { ethers } = require("hardhat");

async function main() {
  const [adminSigner, studentServiceSigner] = await ethers.getSigners();

  if (!adminSigner || !studentServiceSigner) {
    throw new Error("Deployment requires at least two funded signers.");
  }

  const adminAddress = await adminSigner.getAddress();
  const studentServiceAddress = await studentServiceSigner.getAddress();

  const UniversityDiplomaSystem = await ethers.getContractFactory(
    "contracts/UniversityDiplomaSystem.sol:UniversityDiplomaSystem"
  );
  const contract = await UniversityDiplomaSystem.deploy(adminAddress, studentServiceAddress);
  await contract.deployed();

  const adminRole = await contract.ADMIN_ROLE();
  const studentServiceRole = await contract.STUDENT_SERVICE_ROLE();

  const [adminHasAdminRole, adminHasStudentServiceRole, studentServiceHasRole] = await Promise.all([
    contract.hasRole(adminRole, adminAddress),
    contract.hasRole(studentServiceRole, adminAddress),
    contract.hasRole(studentServiceRole, studentServiceAddress)
  ]);

  console.log("UniversityDiplomaSystem deployed");
  console.log("Contract:", contract.address);
  console.log("Admin (signer #0):", adminAddress);
  console.log("Student service (signer #1):", studentServiceAddress);
  console.log("Admin has ADMIN_ROLE:", adminHasAdminRole);
  console.log("Admin has STUDENT_SERVICE_ROLE:", adminHasStudentServiceRole);
  console.log("Student service has STUDENT_SERVICE_ROLE:", studentServiceHasRole);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
