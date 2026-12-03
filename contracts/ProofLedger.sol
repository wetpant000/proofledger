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
 *  - Merkle-root batches (anchorBatch): for a whole class, only ONE root is stored. The contract rebuilds the
 *    root from the certificates itself, checks the issuer's signature on it, and emits one small event per
 *    certificate instead of storing it. Anyone can later prove a certificate's inclusion against the root.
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

    struct Anchor {
        address issuer;
        bytes32 root;
        uint64 anchoredAt;
        uint32 count;
        bytes signature;
    }

    uint256 public constant MAX_ANCHOR = 1000;
    uint256 public anchorCount;
    mapping(uint256 => Anchor) private _anchors;                // anchorId (from 1) => batch root
    mapping(bytes32 => uint64) private _anchoredRevokedAt;      // only written when revoked
    mapping(bytes32 => string) private _anchoredRevokeReason;

    event IssuerRegistered(address indexed issuer, string name);
    event IssuerStatusChanged(address indexed issuer, bool active);
    event BatchIssued(uint256 indexed batchId, address indexed issuer, uint256 count);
    event CertificateIssued(bytes32 indexed certId, address indexed issuer, address indexed student, bytes32 docHash, uint256 batchId);
    event CertificateRevoked(bytes32 indexed certId, address indexed issuer, string reason);
    event BatchAnchored(uint256 indexed anchorId, address indexed issuer, bytes32 root, uint256 count);
    event CertificateAnchored(bytes32 indexed certId, bytes32 indexed docHash, address indexed student, uint256 anchorId, uint256 index, string credType);
    event AnchoredCertificateRevoked(bytes32 indexed certId, uint256 indexed anchorId, string reason);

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
    error UnknownAnchor(uint256 anchorId);
    error BadProof();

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

    // ───────────── Merkle-root batches ─────────────

    /// @notice Leaf of a certificate in a Merkle batch (digest hashed again, so a leaf can never pass as a node).
    function leafOf(CertInput calldata c) public pure returns (bytes32) {
        return keccak256(bytes.concat(certDigest(c)));
    }

    /// @notice What the issuer signs (EIP-191) for a Merkle batch: the root, bound to this chain and contract.
    function anchorHash(bytes32 root) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), root));
    }

    function anchorBatch(CertInput[] calldata items, bytes calldata signature) external returns (uint256 anchorId) {
        if (!_issuers[msg.sender].active) revert NotActiveIssuer(msg.sender);
        uint256 n = items.length;
        if (n == 0 || n > MAX_ANCHOR) revert BadBatchSize(n);
        bytes32[] memory layer = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            CertInput calldata c = items[i];
            if (c.certId == bytes32(0) || c.docHash == bytes32(0) || c.student == address(0)) revert ZeroValue();
            layer[i] = leafOf(c);
        }
        bytes32 root = _root(layer);
        address signer = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(anchorHash(root)), signature);
        if (signer != msg.sender) revert BadSignature(signer);

        anchorId = ++anchorCount;
        _anchors[anchorId] = Anchor(msg.sender, root, uint64(block.timestamp), uint32(n), signature);
        for (uint256 i; i < n; ++i) {
            CertInput calldata c = items[i];
            emit CertificateAnchored(c.certId, c.docHash, c.student, anchorId, i, c.credType);
        }
        emit BatchAnchored(anchorId, msg.sender, root, n);
    }

    /// @notice True if the certificate is in anchored batch `anchorId` (proof: sibling hashes, leaf to root).
    function verifyAnchored(uint256 anchorId, CertInput calldata c, bytes32[] calldata proof) public view returns (bool) {
        bytes32 h = leafOf(c);
        for (uint256 i; i < proof.length; ++i) h = _hashPair(h, proof[i]);
        return h == _anchors[anchorId].root && h != bytes32(0);
    }

    function revokeAnchored(uint256 anchorId, CertInput calldata c, bytes32[] calldata proof, string calldata reason) external {
        Anchor storage a = _anchors[anchorId];
        if (a.issuer == address(0)) revert UnknownAnchor(anchorId);
        if (a.issuer != msg.sender) revert NotCertificateIssuer(c.certId);
        if (!verifyAnchored(anchorId, c, proof)) revert BadProof();
        if (_anchoredRevokedAt[c.certId] != 0) revert AlreadyRevoked(c.certId);
        if (bytes(reason).length == 0) revert EmptyReason();
        _anchoredRevokedAt[c.certId] = uint64(block.timestamp);
        _anchoredRevokeReason[c.certId] = reason;
        emit AnchoredCertificateRevoked(c.certId, anchorId, reason);
    }

    function getAnchor(uint256 anchorId) external view returns (Anchor memory) {
        return _anchors[anchorId];
    }

    function anchoredStatus(bytes32 certId) external view returns (uint64 revokedAt, string memory reason) {
        return (_anchoredRevokedAt[certId], _anchoredRevokeReason[certId]);
    }

    /// @dev Builds the root in place: pairs hashed in sorted order, an odd last node moves up unchanged.
    function _root(bytes32[] memory layer) internal pure returns (bytes32) {
        uint256 n = layer.length;
        while (n > 1) {
            uint256 m;
            for (uint256 i; i < n; i += 2) layer[m++] = i + 1 < n ? _hashPair(layer[i], layer[i + 1]) : layer[i];
            n = m;
        }
        return layer[0];
    }

    function _hashPair(bytes32 a, bytes32 b) private pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    // ───────────── revocation (stored certificates) ─────────────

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
