import { describe, expect, it } from "vitest";
import {
  createAuctioneerIdentity,
  revealAndSettleBids,
  submitSealedBid,
  verifyAuctioneerCard,
} from "../src/auction";

describe("QoreSealedBid — Post-Quantum Sealed-Bid Auction Engine", () => {
  it("verifies ML-DSA-87 RecipientCard and builds MsgRegisterKEMKey", () => {
    const auctioneer = createAuctioneerIdentity();
    expect(auctioneer.registerKemMsgTypeUrl).toBe("/qorechain.pqc.v1.MsgRegisterKEMKey");
    expect(auctioneer.registerKemMsgBytesLen).toBeGreaterThan(1568);

    const recipient = verifyAuctioneerCard(auctioneer);
    expect(recipient.mlkemPublicKey.length).toBe(1568);
    expect(recipient.x25519PublicKey?.length).toBe(32);
  });

  it("seals bids with anonymous hybrid ML-KEM-1024 + X25519 and settles highest valid winner", async () => {
    const auctioneer = createAuctioneerIdentity();
    const recipient = verifyAuctioneerCard(auctioneer);
    const auctionId = "AUC-QORE-2026-01";

    const bidAlice = await submitSealedBid({
      auctionId,
      bidderName: "Alice",
      bidderAddress: "qor1alice0000000000000000000000000000001",
      amountQor: 42.5,
      nonce: "alice-salt-991",
      memo: "Treasury validator slot #1",
      recipient,
    });

    const bidBob = await submitSealedBid({
      auctionId,
      bidderName: "Bob",
      bidderAddress: "qor1bob000000000000000000000000000000002",
      amountQor: 68.0,
      nonce: "bob-salt-774",
      memo: "Priority blockspace reserve",
      recipient,
    });

    expect(bidAlice.anonymousHintZeroed).toBe(true);
    expect(bidBob.anonymousHintZeroed).toBe(true);
    expect(bidAlice.envelopeText.startsWith("qoreseal:")).toBe(true);

    const results = await revealAndSettleBids({
      submissions: [bidAlice, bidBob],
      auctioneerKeys: auctioneer.sealKeys,
    });

    expect(results).toHaveLength(2);
    expect(results[0].bidderName).toBe("Bob");
    expect(results[0].amountQor).toBe(68.0);
    expect(results[0].commitmentValid).toBe(true);
    expect(results[0].isWinner).toBe(true);
    expect(results[1].isWinner).toBe(false);
  });

  it("rejects reveal if AAD bidder context is tampered", async () => {
    const auctioneer = createAuctioneerIdentity();
    const recipient = verifyAuctioneerCard(auctioneer);

    const bid = await submitSealedBid({
      auctionId: "AUC-TAMPER-TEST",
      bidderName: "Carol",
      bidderAddress: "qor1carol0000000000000000000000000000003",
      amountQor: 55.0,
      nonce: "carol-salt-333",
      memo: "Confidential bid",
      recipient,
    });

    await expect(
      revealAndSettleBids({
        submissions: [bid],
        auctioneerKeys: auctioneer.sealKeys,
        overrideAadBidder: "qor1attacker000000000000000000000000000",
      }),
    ).rejects.toThrow();
  });

  it("rejects opening with wrong auctioneer SealKeyPair", async () => {
    const auctioneer = createAuctioneerIdentity();
    const wrongAuctioneer = createAuctioneerIdentity();
    const recipient = verifyAuctioneerCard(auctioneer);

    const bid = await submitSealedBid({
      auctionId: "AUC-WRONG-KEY",
      bidderName: "Dave",
      bidderAddress: "qor1dave00000000000000000000000000000004",
      amountQor: 19.25,
      nonce: "dave-salt-101",
      memo: "Sealed bid",
      recipient,
    });

    await expect(
      revealAndSettleBids({
        submissions: [bid],
        auctioneerKeys: wrongAuctioneer.sealKeys,
      }),
    ).rejects.toThrow();
  });
});
