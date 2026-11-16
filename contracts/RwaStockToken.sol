// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title RwaStockToken (rFMELI)
 * @notice Exchange-Grade BEP-20 Tokenized Equity for National Iranian Copper Industries (FMELI)
 * @dev Designed for 100% compatibility with self-custody wallets (MetaMask, TrustWallet, Ledger),
 *      DEX Concentrated Liquidity Pools (PancakeSwap v3), and CEX hot-wallet sweeps.
 *      - Zero transfer tax (0% fee on transfer/transferFrom)
 *      - Zero transfer blacklists or whitelists
 *      - Non-rebasing balance accounting (corporate actions use Accumulating Backing Ratio)
 *      - Hard on-chain supply cap strictly bound to off-chain Samat brokerage custody
 */
contract RwaStockToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    string public underlyingBourseSymbol;
    string public tsetmcInsCode;

    uint256 public totalSupply;
    uint256 public backedSupplyCap;
    uint256 public backingRatioBps; // 10000 = 1.0000 underlying share per 1 token

    bytes32 public latestProofHash;
    string public latestProofNote;
    uint256 public lastAttestedAt;

    address public owner;
    address public pendingOwner;
    address public primaryVault;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nonces;

    bytes32 public immutable DOMAIN_SEPARATOR;
    // keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)")
    bytes32 public constant PERMIT_TYPEHASH =
        0x6e71edae12b1b97f4d1f60370fef10105fa2faae0126114a169c64845d6126c9;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event PrimaryVaultUpdated(address indexed oldVault, address indexed newVault);
    event ReserveCapSynced(
        uint256 oldCap,
        uint256 newCap,
        uint256 backingRatioBps,
        bytes32 indexed proofHash,
        string proofNote,
        uint256 timestamp
    );
    event BackingRatioUpdated(
        uint256 oldRatioBps,
        uint256 newRatioBps,
        bytes32 indexed proofHash,
        string proofNote,
        uint256 timestamp
    );

    error Unauthorized();
    error ZeroAddress();
    error InvalidProofHash();
    error CapBelowCurrentSupply(uint256 currentSupply, uint256 requestedCap);
    error ExceedsBackedSupplyCap(uint256 requestedTotal, uint256 cap);
    error RatioCannotDecrease(uint256 currentRatioBps, uint256 requestedRatioBps);
    error PermitExpired(uint256 deadline);
    error InvalidSignature();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyMinter() {
        if (msg.sender != owner && msg.sender != primaryVault) revert Unauthorized();
        _;
    }

    constructor(
        string memory _name,
        string memory _symbol,
        string memory _underlyingBourseSymbol,
        string memory _tsetmcInsCode,
        uint256 _initialBackedShares,
        uint256 _initialBackingRatioBps,
        bytes32 _initialProofHash,
        string memory _initialProofNote
    ) {
        if (_initialProofHash == bytes32(0)) revert InvalidProofHash();
        name = _name;
        symbol = _symbol;
        underlyingBourseSymbol = _underlyingBourseSymbol;
        tsetmcInsCode = _tsetmcInsCode;

        owner = msg.sender;
        primaryVault = msg.sender;

        backedSupplyCap = _initialBackedShares * (10 ** uint256(decimals));
        backingRatioBps = _initialBackingRatioBps > 0 ? _initialBackingRatioBps : 10_000;
        latestProofHash = _initialProofHash;
        latestProofNote = _initialProofNote;
        lastAttestedAt = block.timestamp;

        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes(_name)),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );

        emit OwnershipTransferred(address(0), msg.sender);
        emit ReserveCapSynced(
            0,
            backedSupplyCap,
            backingRatioBps,
            _initialProofHash,
            _initialProofNote,
            block.timestamp
        );
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            require(allowed >= value, "ERC20: insufficient allowance");
            unchecked {
                allowance[from][msg.sender] = allowed - value;
            }
        }
        _transfer(from, to, value);
        return true;
    }

    function _transfer(address from, address to, uint256 value) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 senderBalance = balanceOf[from];
        require(senderBalance >= value, "ERC20: transfer amount exceeds balance");
        unchecked {
            balanceOf[from] = senderBalance - value;
            balanceOf[to] += value;
        }
        emit Transfer(from, to, value);
    }

    /**
     * @notice Mint new tokens strictly within the attested Samat custody cap.
     */
    function mint(address to, uint256 amount) external onlyMinter {
        if (to == address(0)) revert ZeroAddress();
        uint256 nextSupply = totalSupply + amount;
        if (nextSupply > backedSupplyCap) {
            revert ExceedsBackedSupplyCap(nextSupply, backedSupplyCap);
        }
        totalSupply = nextSupply;
        unchecked {
            balanceOf[to] += amount;
        }
        emit Transfer(address(0), to, amount);
    }

    /**
     * @notice Burn tokens from caller's balance (used during redemptions).
     */
    function burn(uint256 amount) external {
        uint256 accountBalance = balanceOf[msg.sender];
        require(accountBalance >= amount, "ERC20: burn amount exceeds balance");
        unchecked {
            balanceOf[msg.sender] = accountBalance - amount;
            totalSupply -= amount;
        }
        emit Transfer(msg.sender, address(0), amount);
    }

    /**
     * @notice Sync on-chain supply cap when new shares are settled in the brokerage custody account.
     * @param newCapWholeTokens New cap in whole token units (e.g. 5350 or 55350)
     * @param proofHash Keccak-256 / SHA-256 digest of the brokerage portfolio certificate
     * @param proofNote Human-readable reference for the attestation
     */
    function updateBackedCap(
        uint256 newCapWholeTokens,
        bytes32 proofHash,
        string calldata proofNote
    ) external onlyOwner {
        if (proofHash == bytes32(0)) revert InvalidProofHash();
        uint256 newCapWei = newCapWholeTokens * (10 ** uint256(decimals));
        if (newCapWei < totalSupply) {
            revert CapBelowCurrentSupply(totalSupply, newCapWei);
        }
        uint256 oldCap = backedSupplyCap;
        backedSupplyCap = newCapWei;
        latestProofHash = proofHash;
        latestProofNote = proofNote;
        lastAttestedAt = block.timestamp;

        emit ReserveCapSynced(
            oldCap,
            newCapWei,
            backingRatioBps,
            proofHash,
            proofNote,
            block.timestamp
        );
    }

    /**
     * @notice Compound cash dividends (DPS) or bonus shares into each token's backing ratio.
     *         Ensures CEX wallets and DEX pools automatically gain the corporate action value.
     */
    function updateBackingRatio(
        uint256 newRatioBps,
        bytes32 proofHash,
        string calldata proofNote
    ) external onlyOwner {
        if (proofHash == bytes32(0)) revert InvalidProofHash();
        if (newRatioBps < backingRatioBps) {
            revert RatioCannotDecrease(backingRatioBps, newRatioBps);
        }
        uint256 oldRatio = backingRatioBps;
        backingRatioBps = newRatioBps;
        latestProofHash = proofHash;
        latestProofNote = proofNote;
        lastAttestedAt = block.timestamp;

        emit BackingRatioUpdated(
            oldRatio,
            newRatioBps,
            proofHash,
            proofNote,
            block.timestamp
        );
    }

    function setPrimaryVault(address newVault) external onlyOwner {
        if (newVault == address(0)) revert ZeroAddress();
        address oldVault = primaryVault;
        primaryVault = newVault;
        emit PrimaryVaultUpdated(oldVault, newVault);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert Unauthorized();
        address oldOwner = owner;
        owner = pendingOwner;
        pendingOwner = address(0);
        emit OwnershipTransferred(oldOwner, owner);
    }

    /**
     * @notice Returns required underlying shares in Samat custody for current on-chain supply.
     */
    function requiredCustodyShares() external view returns (uint256) {
        return (totalSupply * backingRatioBps) / (10_000 * (10 ** uint256(decimals)));
    }

    function permit(
        address tokenOwner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        if (block.timestamp > deadline) revert PermitExpired(deadline);
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                DOMAIN_SEPARATOR,
                keccak256(abi.encode(PERMIT_TYPEHASH, tokenOwner, spender, value, nonces[tokenOwner]++, deadline))
            )
        );
        address recovered = ecrecover(digest, v, r, s);
        if (recovered == address(0) || recovered != tokenOwner) revert InvalidSignature();
        allowance[tokenOwner][spender] = value;
        emit Approval(tokenOwner, spender, value);
    }
}
