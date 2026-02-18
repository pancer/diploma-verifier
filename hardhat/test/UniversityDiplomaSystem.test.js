const { expect } = require("chai");
const { ethers } = require("hardhat");

async function expectRevert(promise, messagePart) {
  let reverted = false;

  try {
    await promise;
  } catch (error) {
    reverted = true;
    if (messagePart) {
      expect(String(error.message)).to.include(messagePart);
    }
  }

  expect(reverted).to.equal(true);
}

describe("UniversityDiplomaSystem baseline behavior", function () {
  let contract;
  let admin;
  let studentService;
  let student;
  let other;

  async function issueDiploma({
    issuer,
    studentAddress,
    firstName = "Ana",
    lastName = "Doe",
    studentIndex = "RA-2026-001",
    fieldOfStudy = "Computer Science",
    grades = '{"Math":10}',
    credits = 240,
    gpa = 950,
    graduationDate = 1719705600,
    transcriptData = '{"university":"Test"}',
    tokenURI = "ipfs://metadata"
  } = {}) {
    return contract.connect(issuer).issueDiploma(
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
    );
  }

  beforeEach(async () => {
    [admin, studentService, student, other] = await ethers.getSigners();

    const UniversityDiplomaSystem = await ethers.getContractFactory(
      "contracts/UniversityDiplomaSystem.sol:UniversityDiplomaSystem"
    );
    contract = await UniversityDiplomaSystem.deploy(admin.address, studentService.address);
    await contract.deployed();
  });

  it("assigns constructor roles to admin and student service", async () => {
    const adminRole = await contract.ADMIN_ROLE();
    const studentServiceRole = await contract.STUDENT_SERVICE_ROLE();

    expect(await contract.hasRole(adminRole, admin.address)).to.equal(true);
    expect(await contract.hasRole(studentServiceRole, admin.address)).to.equal(true);
    expect(await contract.hasRole(studentServiceRole, studentService.address)).to.equal(true);
    expect(await contract.hasRole(studentServiceRole, other.address)).to.equal(false);
  });

  it("rejects constructor zero addresses", async () => {
    const UniversityDiplomaSystem = await ethers.getContractFactory(
      "contracts/UniversityDiplomaSystem.sol:UniversityDiplomaSystem"
    );

    await expectRevert(
      UniversityDiplomaSystem.deploy(ethers.constants.AddressZero, studentService.address),
      "InvalidAdminAddress"
    );

    await expectRevert(
      UniversityDiplomaSystem.deploy(admin.address, ethers.constants.AddressZero),
      "InvalidStudentServiceAddress"
    );
  });

  it("allows only STUDENT_SERVICE_ROLE to issue diploma", async () => {
    await expectRevert(
      issueDiploma({ issuer: other, studentAddress: student.address, studentIndex: "IDX-01" }),
      "AccessControl"
    );

    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-01"
    });

    expect((await contract.totalSupply()).toNumber()).to.equal(1);
    expect(await contract.ownerOf(1)).to.equal(student.address);
  });

  it("invalidates previous valid diploma when issuing a new one for same index", async () => {
    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-02"
    });

    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      firstName: "Ana2",
      studentIndex: "IDX-02",
      tokenURI: "ipfs://metadata-2"
    });

    expect((await contract.totalSupply()).toNumber()).to.equal(2);
    expect(await contract.isValid(1)).to.equal(false);
    expect(await contract.isValid(2)).to.equal(true);
    expect((await contract.getValidDiplomaByIndex("IDX-02")).toNumber()).to.equal(2);
  });

  it("validates issue inputs", async () => {
    await expectRevert(
      issueDiploma({
        issuer: studentService,
        studentAddress: ethers.constants.AddressZero,
        studentIndex: "IDX-02A"
      }),
      "InvalidStudentAddress"
    );

    await expectRevert(
      issueDiploma({
        issuer: studentService,
        studentAddress: student.address,
        studentIndex: "",
        tokenURI: "ipfs://x"
      }),
      "EmptyStudentIndex"
    );

    await expectRevert(
      issueDiploma({
        issuer: studentService,
        studentAddress: student.address,
        studentIndex: "IDX-02B",
        tokenURI: ""
      }),
      "EmptyTokenURI"
    );

    await expectRevert(
      issueDiploma({
        issuer: studentService,
        studentAddress: student.address,
        studentIndex: "IDX-02C",
        gpa: 1001,
        tokenURI: "ipfs://x"
      }),
      "InvalidGPA"
    );
  });

  it("returns diploma payload through getDiploma and deduplicates student indices", async () => {
    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-03",
      firstName: "Mina",
      lastName: "Jones",
      fieldOfStudy: "Electrical Engineering",
      grades: '{"Signals":9}',
      credits: 180,
      gpa: 875,
      graduationDate: 1704067200,
      transcriptData: '{"faculty":"EE"}',
      tokenURI: "ipfs://meta-3"
    });

    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-03",
      firstName: "Mina",
      lastName: "Jones",
      tokenURI: "ipfs://meta-4"
    });

    const diploma = await contract.callStatic.getDiploma(1);

    expect(diploma.firstName).to.equal("Mina");
    expect(diploma.lastName).to.equal("Jones");
    expect(diploma.studentIndex).to.equal("IDX-03");
    expect(diploma.fieldOfStudy).to.equal("Electrical Engineering");
    expect(diploma.grades).to.equal('{"Signals":9}');
    expect(diploma.credits.toNumber()).to.equal(180);
    expect(diploma.gpa.toNumber()).to.equal(875);
    expect(diploma.graduationDate.toNumber()).to.equal(1704067200);
    expect(diploma.transcriptData).to.equal('{"faculty":"EE"}');
    expect(diploma.isValid).to.equal(false);
    expect(diploma.issuedBy).to.equal(studentService.address);
    expect(diploma.owner).to.equal(student.address);

    const tokenIds = await contract.callStatic.getDiplomasByIndex("IDX-03");
    expect(tokenIds.map((x) => x.toNumber())).to.deep.equal([1, 2]);

    const indices = await contract.getStudentIndices(student.address);
    expect(indices).to.deep.equal(["IDX-03"]);
  });

  it("allows only ADMIN_ROLE to invalidate and validate diplomas", async () => {
    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-04"
    });

    await expectRevert(
      contract.connect(other).invalidateDiploma(1, "Unauthorized"),
      "AccessControl"
    );

    await contract.connect(admin).invalidateDiploma(1, "Admin revoke");
    expect(await contract.isValid(1)).to.equal(false);

    await expectRevert(
      contract.connect(other).validateDiploma(1),
      "AccessControl"
    );

    await contract.connect(admin).validateDiploma(1);
    expect(await contract.isValid(1)).to.equal(true);
  });

  it("validateDiploma enforces one valid diploma per index", async () => {
    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-04B",
      tokenURI: "ipfs://meta-1"
    });

    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-04B",
      tokenURI: "ipfs://meta-2"
    });

    expect(await contract.isValid(1)).to.equal(false);
    expect(await contract.isValid(2)).to.equal(true);

    await contract.connect(admin).validateDiploma(1);

    expect(await contract.isValid(1)).to.equal(true);
    expect(await contract.isValid(2)).to.equal(false);
    expect((await contract.getValidDiplomaByIndex("IDX-04B")).toNumber()).to.equal(1);
  });

  it("reverts getValidDiplomaByIndex when no valid diploma exists", async () => {
    await issueDiploma({
      issuer: studentService,
      studentAddress: student.address,
      studentIndex: "IDX-05"
    });

    await contract.connect(admin).invalidateDiploma(1, "Revoked");

    await expectRevert(
      contract.getValidDiplomaByIndex("IDX-05"),
      "NoValidDiplomaFound"
    );
  });

  it("grants and revokes roles through admin wrapper functions", async () => {
    const studentServiceRole = await contract.STUDENT_SERVICE_ROLE();

    await contract.connect(admin).grantRoleWithLog(other.address, studentServiceRole);
    expect(await contract.hasRole(studentServiceRole, other.address)).to.equal(true);

    await contract.connect(admin).revokeRoleWithLog(other.address, studentServiceRole);
    expect(await contract.hasRole(studentServiceRole, other.address)).to.equal(false);
  });
});
