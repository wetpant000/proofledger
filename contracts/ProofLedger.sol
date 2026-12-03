// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title ProofLedger
 * @notice Tamper-evident academic certificates.
 *         Only a certificate's fingerprint (hash of the issued file) goes on-chain, never personal data.
 *
 *  - The owner (an accreditation body) approves issuers.
 *  - An approved issuer registers a batch of one or more certificates in one transaction and
 *    signs the batch (EIP-191 personal_sign). The contract checks the signer is the sender, so the
 *    signature stored on-chain can be re-checked by anyone, off-chain, forever.
 *  - Only the original issuer can revoke a certificate; the record stays, its status changes.
 */
contract ProofLedger is Ownable {
    struct Issuer {
        string name;
        bool active;
        uint64 registeredAt;
    }

    struct CertInput {
        bytes32 certId;      // random id chosen before the PDF is built (it is in the QR)
        bytes32 docHash;     // keccak256 of the final PDF bytes
        address student;     // the holder's address (DID-style identity)
        string credType;     // e.g. "Degree" — a category, not personal data
    }

    struct Certificate {
        bytes32 docHash;
        address issuer;
        address student;
        string credType;
        uint64 issuedAt;
        uint64 revokedAt;    // 0 = not revoked
        string revokeReason;
        uint256 batchId;
    }

    struct Batch {
        address issuer;
        bytes signature;
        bytes32[] certIds;
    }

    uint256 public constant MAX_BATCH = 50;

    mapping(address => Issuer) private _issuers;
    address[] private _issuerList;

    mapping(bytes32 => Certificate) private _certs;       // certId => certificate
    mapping(bytes32 => bytes32) private _idByHash;        // docHash => certId
    mapping(address => bytes32[]) private _byStudent;
    mapping(address => bytes32[]) private _byIssuer;
    Batch[] private _batches;                             // batchId = index + 1

    event IssuerRegistered(address indexed issuer, string name);
    event IssuerStatusChanged(address indexed issuer, bool active);
    event BatchIssued(uint256 indexed batchId, address indexed issuer, uint256 count);
    event CertificateIssued(bytes32 indexed certId, address indexed issuer, address indexed student, bytes32 docHash, uint256 batchId);
    event CertificateRevoked(bytes32 indexed certId, address indexed issuer, string reason);

    error NotActiveIssuer(address account);
    error EmptyName();
    error AlreadyIssuer(address account);
    error UnknownIssuer(address account);
    error BadBatchSize(uint256 size);
    error ZeroValue();
    error CertIdTaken(bytes32 certId);
    error HashTaken(bytes32 docHash);
    error BadSignature(address recovered);
    error UnknownCertificate(bytes32 certId);
    error NotCertificateIssuer(bytes32 certId);
    error AlreadyRevoked(bytes32 certId);
    error EmptyReason();

    constructor(address admin) Ownable(admin) {}

    // ───────────── issuer registry (admin) ─────────────

    function registerIssuer(address account, string calldata name) external onlyOwner {
        if (account == address(0)) revert ZeroValue();
        if (bytes(name).length == 0) revert EmptyName();
        if (_issuers[account].registeredAt != 0) revert AlreadyIssuer(account);
        _issuers[account] = Issuer(name, true, uint64(block.timestamp));
        _issuerList.push(account);
        emit IssuerRegistered(account, name);
    }

    function setIssuerActive(address account, bool active) external onlyOwner {
        if (_issuers[account].registeredAt == 0) revert UnknownIssuer(account);
        _issuers[account].active = active;
        emit IssuerStatusChanged(account, active);
    }

    // ───────────── issuing ─────────────

    /// @notice The digest of one certificate, as signed inside a batch.
    function certDigest(CertInput calldata c) public pure returns (bytes32) {
        return keccak256(abi.encode(c.certId, c.docHash, c.student, keccak256(bytes(c.credType))));
    }

    /// @notice What the issuer signs (with the EIP-191 prefix) for a batch: bound to this chain and contract.
    function batchHash(bytes32[] memory digests) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), digests));
    }

    function issue(CertInput[] calldata items, bytes calldata signature) external returns (uint256 batchId) {
        if (!_issuers[msg.sender].active) revert NotActiveIssuer(msg.sender);
        uint256 n = items.length;
        if (n == 0 || n > MAX_BATCH) revert BadBatchSize(n);

        bytes32[] memory digests = new bytes32[](n);
        bytes32[] memory ids = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            digests[i] = certDigest(items[i]);
            ids[i] = items[i].certId;
        }
        address signer = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(batchHash(digests)), signature);
        if (signer != msg.sender) revert BadSignature(signer);

        _batches.push();
        batchId = _batches.length;
        Batch storage b = _batches[batchId - 1];
        b.issuer = msg.sender;
        b.signature = signature;
        b.certIds = ids;

        for (uint256 i; i < n; ++i) {
            CertInput calldata c = items[i];
            if (c.certId == bytes32(0) || c.docHash == bytes32(0) || c.student == address(0)) revert ZeroValue();
            if (_certs[c.certId].issuedAt != 0) revert CertIdTaken(c.certId);
            if (_idByHash[c.docHash] != bytes32(0)) revert HashTaken(c.docHash);
            _certs[c.certId] = Certificate(c.docHash, msg.sender, c.student, c.credType, uint64(block.timestamp), 0, "", batchId);
            _idByHash[c.docHash] = c.certId;
            _byStudent[c.student].push(c.certId);
            _byIssuer[msg.sender].push(c.certId);
            emit CertificateIssued(c.certId, msg.sender, c.student, c.docHash, batchId);
        }
        emit BatchIssued(batchId, msg.sender, n);
    }

    function revoke(bytes32 certId, string calldata reason) external {
        Certificate storage c = _certs[certId];
        if (c.issuedAt == 0) revert UnknownCertificate(certId);
        if (c.issuer != msg.sender) revert NotCertificateIssuer(certId);
        if (c.revokedAt != 0) revert AlreadyRevoked(certId);
        if (bytes(reason).length == 0) revert EmptyReason();
        c.revokedAt = uint64(block.timestamp);
        c.revokeReason = reason;
        emit CertificateRevoked(certId, msg.sender, reason);
    }

    // ───────────── reads (free for verifiers) ─────────────

    function getIssuer(address account) external view returns (Issuer memory) {
        return _issuers[account];
    }

    function getIssuers() external view returns (address[] memory) {
        return _issuerList;
    }

    function getCertificate(bytes32 certId) external view returns (Certificate memory) {
        return _certs[certId];
    }

    function certIdByHash(bytes32 docHash) external view returns (bytes32) {
        return _idByHash[docHash];
    }

    function getBatch(uint256 batchId) external view returns (Batch memory) {
        return _batches[batchId - 1];
    }

    function certsOfStudent(address student) external view returns (bytes32[] memory) {
        return _byStudent[student];
    }

    function certsOfIssuer(address issuer) external view returns (bytes32[] memory) {
        return _byIssuer[issuer];
    }
}
