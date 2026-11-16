// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IRwaStockToken is IERC20Minimal {
    function mint(address to, uint256 amount) external;
    function burn(uint256 amount) external;
    function backedSupplyCap() external view returns (uint256);
    function totalSupply() external view returns (uint256);
}

/**
 * @title RwaPrimaryVault
 * @notice Primary Issuance, Redemption & Custodial-to-Wallet Bridge for $rFMELI on BNB Smart Chain
 * @dev Uses EIP-712 quotes signed by rwastocks.online oracle so the backend pays ZERO gas for price updates.
 */
contract RwaPrimaryVault {
    IRwaStockToken public immutable rwaToken;
    IERC20Minimal public immutable usdtToken;

    address public owner;
    address public oracleSigner;
    address public treasury;
    bool public paused;

    mapping(bytes32 => bool) public usedQuotes;

    bytes32 public immutable DOMAIN_SEPARATOR;
    // keccak256("RwaQuote(address wallet,bool isBuy,uint256 rwaAmountWei,uint256 usdtAmountWei,uint256 expiry,bytes32 quoteId)")
    bytes32 public constant QUOTE_TYPEHASH =
        keccak256("RwaQuote(address wallet,bool isBuy,uint256 rwaAmountWei,uint256 usdtAmountWei,uint256 expiry,bytes32 quoteId)");

    // keccak256("ClaimVoucher(address wallet,uint256 rwaAmountWei,uint256 expiry,bytes32 voucherId)")
    bytes32 public constant CLAIM_TYPEHASH =
        keccak256("ClaimVoucher(address wallet,uint256 rwaAmountWei,uint256 expiry,bytes32 voucherId)");

    event PrimaryMint(
        address indexed wallet,
        uint256 rwaAmountWei,
        uint256 usdtPaidWei,
        bytes32 indexed quoteId
    );
    event PrimaryRedeem(
        address indexed wallet,
        uint256 rwaBurnedWei,
        uint256 usdtPayoutWei,
        bytes32 indexed quoteId,
        bool settledInstantly
    );
    event CustodialSharesClaimed(
        address indexed wallet,
        uint256 rwaAmountWei,
        bytes32 indexed voucherId
    );
    event OracleSignerUpdated(address indexed oldSigner, address indexed newSigner);

    error Unauthorized();
    error VaultPaused();
    error QuoteExpired(uint256 expiry);
    error QuoteAlreadyUsed(bytes32 quoteId);
    error InvalidOracleSignature();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert VaultPaused();
        _;
    }

    constructor(
        address _rwaToken,
        address _usdtToken,
        address _oracleSigner,
        address _treasury
    ) {
        rwaToken = IRwaStockToken(_rwaToken);
        usdtToken = IERC20Minimal(_usdtToken);
        owner = msg.sender;
        oracleSigner = _oracleSigner;
        treasury = _treasury;

        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("RwaStocksPrimaryVault")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );
    }

    function mintWithQuote(
        uint256 rwaAmountWei,
        uint256 usdtAmountWei,
        uint256 expiry,
        bytes32 quoteId,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external whenNotPaused {
        if (block.timestamp > expiry) revert QuoteExpired(expiry);
        if (usedQuotes[quoteId]) revert QuoteAlreadyUsed(quoteId);

        bytes32 structHash = keccak256(
            abi.encode(
                QUOTE_TYPEHASH,
                msg.sender,
                true,
                rwaAmountWei,
                usdtAmountWei,
                expiry,
                quoteId
            )
        );
        _verifyOracle(structHash, v, r, s);
        usedQuotes[quoteId] = true;

        require(
            usdtToken.transferFrom(msg.sender, treasury, usdtAmountWei),
            "USDT transfer failed"
        );
        rwaToken.mint(msg.sender, rwaAmountWei);

        emit PrimaryMint(msg.sender, rwaAmountWei, usdtAmountWei, quoteId);
    }

    function claimSiteSharesWithVoucher(
        uint256 rwaAmountWei,
        uint256 expiry,
        bytes32 voucherId,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external whenNotPaused {
        if (block.timestamp > expiry) revert QuoteExpired(expiry);
        if (usedQuotes[voucherId]) revert QuoteAlreadyUsed(voucherId);

        bytes32 structHash = keccak256(
            abi.encode(
                CLAIM_TYPEHASH,
                msg.sender,
                rwaAmountWei,
                expiry,
                voucherId
            )
        );
        _verifyOracle(structHash, v, r, s);
        usedQuotes[voucherId] = true;

        rwaToken.mint(msg.sender, rwaAmountWei);
        emit CustodialSharesClaimed(msg.sender, rwaAmountWei, voucherId);
    }

    function setOracleSigner(address newSigner) external onlyOwner {
        address old = oracleSigner;
        oracleSigner = newSigner;
        emit OracleSignerUpdated(old, newSigner);
    }

    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
    }

    function _verifyOracle(
        bytes32 structHash,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) internal view {
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash)
        );
        address recovered = ecrecover(digest, v, r, s);
        if (recovered == address(0) || recovered != oracleSigner) {
            revert InvalidOracleSignature();
        }
    }
}
