# QoreSealedBid

**Post-Quantum Sealed-Bid Auction Studio** built on QoreChain using `@qorechain/qoreseal` (`ML-KEM-1024 + X25519` hybrid encryption) and `@qorechain/qoresign` (`ML-DSA-87 + secp256k1` recipient card authentication).

## Why It Matters
Traditional on-chain auctions leak bid prices in mempools or rely on classical public-key encryption vulnerable to Harvest-Now-Decrypt-Later (HNDL) quantum attacks. `QoreSealedBid` seals every bid inside an **anonymous hybrid QoreSeal envelope** (`anonymous: true`, zeroed recipient hint) bound to `(auctionId, bidderAddress)` via AEAD Associated Data (AAD) and a SHA-256 commit hash.

## Key Features
- **ML-DSA-87 Authenticated RecipientCard**: Auctioneer signs their `ML-KEM-1024 + X25519` keys with `signRecipientCard()` and generates a `/qorechain.pqc.v1.MsgRegisterKEMKey` protobuf payload.
- **Anonymous Hybrid Sealing**: Bids are encrypted with `seal({ mode: "hybrid", anonymous: true, aad })` so neither the bidder identity nor the bid amount is observable before reveal.
- **Tamper-Proof Reveal & Settlement**: `open()` validates both the AEAD AAD context and SHA-256 commitment hash before ranking bids and declaring the winner.

## Quickstart
```bash
npm install
npm test
npm run seal:cli
npm run dev
```

## AI Usage Disclosure
See [AI_USAGE.md](./AI_USAGE.md).

## Author & Testnet Identity
- **GitHub**: `@lalalalalaladev`
- **QoreChain Testnet Wallet**: `qor147w6st206ypnr39ggxmduqc62pzn3mq8tzt0c6`

## License
MIT
