// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Counters.sol";

contract UniversityDiplomaSystem is ERC721URIStorage, AccessControl {
    using Counters for Counters.Counter;

    bytes32 public constant ADMIN_ROLE = DEFAULT_ADMIN_ROLE;
    bytes32 public constant STUDENT_SERVICE_ROLE = keccak256("STUDENT_SERVICE_ROLE");

    uint256 private constant MAX_GPA = 1000;
    uint256 private constant MAX_FUTURE_GRADUATION_OFFSET = 10 * 365 days;

    string private constant SUPERSEDED_BY_NEW_DIPLOMA = "Superseded by new diploma";
    string private constant SUPERSEDED_BY_VALIDATION = "Superseded by diploma validation";

    error InvalidAdminAddress();
    error InvalidStudentServiceAddress();
    error InvalidStudentAddress();
    error EmptyStudentIndex();
    error EmptyFirstName();
    error EmptyLastName();
    error EmptyTokenURI();
    error EmptyReason();
    error InvalidGPA();
    error InvalidGraduationDate();
    error DiplomaDoesNotExist();
    error DiplomaAlreadyInvalid();
    error DiplomaAlreadyValid();
    error NoValidDiplomaFound();

    Counters.Counter private _tokenIdCounter;

    struct Diploma {
        string firstName;
        string lastName;
        string studentIndex;
        string fieldOfStudy;
        string grades;
        uint256 credits;
        uint256 gpa;
        uint256 graduationDate;
        string transcriptData;
        bool isValid;
        uint256 issuedAt;
        address issuedBy;
    }

    mapping(uint256 => Diploma) private _diplomas;
    mapping(string => uint256[]) private _indexToDiplomaIds;
    mapping(string => uint256) private _validDiplomaByIndex;
    mapping(address => string[]) private _studentToIndices;
    mapping(address => mapping(bytes32 => bool)) private _studentHasIndex;

    event DiplomaIssued(
        uint256 indexed tokenId,
        string indexed studentIndex,
        address indexed student,
        address issuedBy,
        uint256 timestamp,
        string firstName,
        string lastName
    );

    event DiplomaInvalidated(
        uint256 indexed tokenId,
        string indexed studentIndex,
        address indexed invalidatedBy,
        uint256 timestamp,
        string reason
    );

    event DiplomaValidated(
        uint256 indexed tokenId,
        string indexed studentIndex,
        address indexed validatedBy,
        uint256 timestamp
    );

    event RoleGrantedWithTimestamp(
        address indexed account,
        bytes32 indexed role,
        address indexed grantedBy,
        uint256 timestamp
    );

    event RoleRevokedWithTimestamp(
        address indexed account,
        bytes32 indexed role,
        address indexed revokedBy,
        uint256 timestamp
    );

    constructor(
        address adminAddress,
        address studentServiceAddress
    ) ERC721("University Diploma", "DIPLOMA") {
        if (adminAddress == address(0)) {
            revert InvalidAdminAddress();
        }

        if (studentServiceAddress == address(0)) {
            revert InvalidStudentServiceAddress();
        }

        _grantRole(ADMIN_ROLE, adminAddress);
        _grantRole(STUDENT_SERVICE_ROLE, adminAddress);
        _grantRole(STUDENT_SERVICE_ROLE, studentServiceAddress);

        _tokenIdCounter.increment();
    }

    function issueDiploma(
        address studentAddress,
        string calldata firstName,
        string calldata lastName,
        string calldata studentIndex,
        string calldata fieldOfStudy,
        string calldata grades,
        uint256 credits,
        uint256 gpa,
        uint256 graduationDate,
        string calldata transcriptData,
        string calldata tokenURI
    ) external onlyRole(STUDENT_SERVICE_ROLE) returns (uint256) {
        _validateIssueInputs(studentAddress, firstName, lastName, studentIndex, gpa, graduationDate, tokenURI);

        uint256 tokenId = _tokenIdCounter.current();
        _tokenIdCounter.increment();

        _invalidateCurrentValidDiploma(studentIndex, msg.sender, SUPERSEDED_BY_NEW_DIPLOMA);

        _safeMint(studentAddress, tokenId);
        _setTokenURI(tokenId, tokenURI);

        _diplomas[tokenId] = Diploma({
            firstName: firstName,
            lastName: lastName,
            studentIndex: studentIndex,
            fieldOfStudy: fieldOfStudy,
            grades: grades,
            credits: credits,
            gpa: gpa,
            graduationDate: graduationDate,
            transcriptData: transcriptData,
            isValid: true,
            issuedAt: block.timestamp,
            issuedBy: msg.sender
        });

        _indexToDiplomaIds[studentIndex].push(tokenId);
        _trackStudentIndex(studentAddress, studentIndex);
        _validDiplomaByIndex[studentIndex] = tokenId;

        emit DiplomaIssued(
            tokenId,
            studentIndex,
            studentAddress,
            msg.sender,
            block.timestamp,
            firstName,
            lastName
        );

        return tokenId;
    }

    function invalidateDiploma(
        uint256 tokenId,
        string calldata reason
    ) external onlyRole(ADMIN_ROLE) {
        _requireDiplomaExists(tokenId);

        if (bytes(reason).length == 0) {
            revert EmptyReason();
        }

        Diploma storage diploma = _diplomas[tokenId];
        if (!diploma.isValid) {
            revert DiplomaAlreadyInvalid();
        }

        diploma.isValid = false;
        if (_validDiplomaByIndex[diploma.studentIndex] == tokenId) {
            _validDiplomaByIndex[diploma.studentIndex] = 0;
        }

        emit DiplomaInvalidated(
            tokenId,
            diploma.studentIndex,
            msg.sender,
            block.timestamp,
            reason
        );
    }

    function validateDiploma(uint256 tokenId) external onlyRole(ADMIN_ROLE) {
        _requireDiplomaExists(tokenId);

        Diploma storage diploma = _diplomas[tokenId];
        if (diploma.isValid) {
            revert DiplomaAlreadyValid();
        }

        _invalidateCurrentValidDiploma(diploma.studentIndex, msg.sender, SUPERSEDED_BY_VALIDATION);

        diploma.isValid = true;
        _validDiplomaByIndex[diploma.studentIndex] = tokenId;

        emit DiplomaValidated(
            tokenId,
            diploma.studentIndex,
            msg.sender,
            block.timestamp
        );
    }

    function getDiploma(uint256 tokenId) external view returns (
        string memory firstName,
        string memory lastName,
        string memory studentIndex,
        string memory fieldOfStudy,
        string memory grades,
        uint256 credits,
        uint256 gpa,
        uint256 graduationDate,
        string memory transcriptData,
        bool isValid,
        uint256 issuedAt,
        address issuedBy,
        address owner
    ) {
        _requireDiplomaExists(tokenId);

        Diploma storage diploma = _diplomas[tokenId];

        return (
            diploma.firstName,
            diploma.lastName,
            diploma.studentIndex,
            diploma.fieldOfStudy,
            diploma.grades,
            diploma.credits,
            diploma.gpa,
            diploma.graduationDate,
            diploma.transcriptData,
            diploma.isValid,
            diploma.issuedAt,
            diploma.issuedBy,
            ownerOf(tokenId)
        );
    }

    function getDiplomasByIndex(string calldata studentIndex)
        external
        view
        returns (uint256[] memory)
    {
        return _indexToDiplomaIds[studentIndex];
    }

    function getValidDiplomaByIndex(string calldata studentIndex)
        external
        view
        returns (uint256)
    {
        uint256 tokenId = _validDiplomaByIndex[studentIndex];
        if (tokenId == 0 || !_diplomas[tokenId].isValid) {
            revert NoValidDiplomaFound();
        }

        return tokenId;
    }

    function getStudentIndices(address studentAddress)
        external
        view
        returns (string[] memory)
    {
        return _studentToIndices[studentAddress];
    }

    function isValid(uint256 tokenId) external view returns (bool) {
        _requireDiplomaExists(tokenId);
        return _diplomas[tokenId].isValid;
    }

    function totalSupply() external view returns (uint256) {
        return _tokenIdCounter.current() - 1;
    }

    function grantRoleWithLog(address account, bytes32 role)
        external
        onlyRole(ADMIN_ROLE)
    {
        grantRole(role, account);

        emit RoleGrantedWithTimestamp(
            account,
            role,
            msg.sender,
            block.timestamp
        );
    }

    function revokeRoleWithLog(address account, bytes32 role)
        external
        onlyRole(ADMIN_ROLE)
    {
        revokeRole(role, account);

        emit RoleRevokedWithTimestamp(
            account,
            role,
            msg.sender,
            block.timestamp
        );
    }

    function isAdmin(address account) external view returns (bool) {
        return hasRole(ADMIN_ROLE, account);
    }

    function isStudentService(address account) external view returns (bool) {
        return hasRole(STUDENT_SERVICE_ROLE, account);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    function _validateIssueInputs(
        address studentAddress,
        string calldata firstName,
        string calldata lastName,
        string calldata studentIndex,
        uint256 gpa,
        uint256 graduationDate,
        string calldata tokenURI
    ) internal view {
        if (studentAddress == address(0)) {
            revert InvalidStudentAddress();
        }

        if (bytes(studentIndex).length == 0) {
            revert EmptyStudentIndex();
        }

        if (bytes(firstName).length == 0) {
            revert EmptyFirstName();
        }

        if (bytes(lastName).length == 0) {
            revert EmptyLastName();
        }

        if (bytes(tokenURI).length == 0) {
            revert EmptyTokenURI();
        }

        if (gpa > MAX_GPA) {
            revert InvalidGPA();
        }

        if (graduationDate == 0 || graduationDate > block.timestamp + MAX_FUTURE_GRADUATION_OFFSET) {
            revert InvalidGraduationDate();
        }
    }

    function _trackStudentIndex(address studentAddress, string calldata studentIndex) internal {
        bytes32 indexHash = keccak256(bytes(studentIndex));
        if (!_studentHasIndex[studentAddress][indexHash]) {
            _studentHasIndex[studentAddress][indexHash] = true;
            _studentToIndices[studentAddress].push(studentIndex);
        }
    }

    function _invalidateCurrentValidDiploma(
        string memory studentIndex,
        address invalidatedBy,
        string memory reason
    ) internal {
        uint256 existingTokenId = _validDiplomaByIndex[studentIndex];
        if (existingTokenId != 0 && _diplomas[existingTokenId].isValid) {
            _diplomas[existingTokenId].isValid = false;

            emit DiplomaInvalidated(
                existingTokenId,
                studentIndex,
                invalidatedBy,
                block.timestamp,
                reason
            );
        }
    }

    function _requireDiplomaExists(uint256 tokenId) internal view {
        if (!_exists(tokenId)) {
            revert DiplomaDoesNotExist();
        }
    }
}
