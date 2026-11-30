import {
  buildRegisterKemKeyMessage,
  envelopeFromText,
  envelopeToText,
  generateSealKeys,
  open,
  parseEnvelope,
  recipientOf,
  seal,
  signRecipientCard,
  verifyRecipientCard,
  type RecipientCard,
  type SealKeyPair,
  type SealRecipient,
} from "@qorechain/qoreseal";
import {
  addressFromPublicKey,
  classicalKeyFromPrivate,
  pqKeyFromSeed,
  type ClassicalKey,
  type PqKeyPair,
} from "@qorechain/qoresign";

export const CHAIN_ID = "qorechain-testnet-1";
export const AUCTION_PURPOSE = "sealed-bid-auction";

export interface AuctioneerIdentity {
  address: string;
  classicalKey: ClassicalKey;
  pqKey: PqKeyPair;
  sealKeys: SealKeyPair;
  card: RecipientCard;
  registerKemMsgTypeUrl: string;
  registerKemMsgBytesLen: number;
}

export interface BidPayload {
  auctionId: string;
  bidderName: string;
  bidderAddress: string;
  amountQor: number;
  nonce: string;
  memo: string;
  submittedAt: string;
}

export interface SealedBidSubmission {
  id: string;
  auctionId: string;
  bidderName: string;
  bidderAddress: string;
  commitmentHex: string;
  envelopeText: string;
  envelopeBytes: number;
  anonymousHintZeroed: boolean;
  aadString: string;
  submittedAt: string;
}

export interface RevealedBid {
  id: string;
  bidderName: string;
  bidderAddress: string;
  amountQor: number;
  nonce: string;
  memo: string;
  commitmentHex: string;
  commitmentValid: boolean;
  aadVerified: boolean;
  isWinner: boolean;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function buildBidAad(auctionId: string, bidderAddress: string): Uint8Array {
  return enc.encode(`${auctionId}|${bidderAddress}`);
}

export async function computeBidCommitment(payload: BidPayload): Promise<string> {
  return sha256Hex(
    `${payload.auctionId}|${payload.bidderAddress}|${payload.amountQor.toFixed(6)}|${payload.nonce}`,
  );
}

export function createAuctioneerIdentity(): AuctioneerIdentity {
  const priv = new Uint8Array(32);
  crypto.getRandomValues(priv);
  const pqSeed = new Uint8Array(32);
  crypto.getRandomValues(pqSeed);

  const classicalKey = classicalKeyFromPrivate(priv);
  const pqKey = pqKeyFromSeed(pqSeed);
  const sealKeys = generateSealKeys();
  const address = addressFromPublicKey(classicalKey.publicKey, classicalKey.type).bech32;

  const card = signRecipientCard({
    chainId: CHAIN_ID,
    address,
    keys: sealKeys,
    classicalKey,
    pqKey,
  });

  const regMsg = buildRegisterKemKeyMessage({
    sender: address,
    mlkemPublicKey: sealKeys.mlkemPublicKey,
  });

  return {
    address,
    classicalKey,
    pqKey,
    sealKeys,
    card,
    registerKemMsgTypeUrl: regMsg.typeUrl,
    registerKemMsgBytesLen: regMsg.value.length,
  };
}

export function verifyAuctioneerCard(identity: AuctioneerIdentity): SealRecipient {
  return verifyRecipientCard({
    card: identity.card,
    chainId: CHAIN_ID,
    address: identity.address,
    pqPublicKey: identity.pqKey.publicKey,
    mlkemPublicKey: identity.sealKeys.mlkemPublicKey,
  });
}

export async function submitSealedBid(params: {
  auctionId: string;
  bidderName: string;
  bidderAddress: string;
  amountQor: number;
  nonce: string;
  memo: string;
  recipient: SealRecipient;
}): Promise<SealedBidSubmission> {
  const submittedAt = new Date().toISOString();
  const payload: BidPayload = {
    auctionId: params.auctionId,
    bidderName: params.bidderName,
    bidderAddress: params.bidderAddress,
    amountQor: params.amountQor,
    nonce: params.nonce,
    memo: params.memo,
    submittedAt,
  };

  const commitmentHex = await computeBidCommitment(payload);
  const aadString = `${params.auctionId}|${params.bidderAddress}`;
  const aad = buildBidAad(params.auctionId, params.bidderAddress);

  const envelope = seal({
    chainId: CHAIN_ID,
    purpose: AUCTION_PURPOSE,
    recipients: [params.recipient],
    plaintext: enc.encode(JSON.stringify(payload)),
    aad,
    mode: "hybrid",
    anonymous: true,
  });

  const parsed = parseEnvelope(envelope);
  const anonymousHintZeroed =
    parsed.anonymous &&
    parsed.entries.length === 1 &&
    parsed.entries[0].hint.every((b) => b === 0);

  return {
    id: `bid-${commitmentHex.slice(0, 10)}`,
    auctionId: params.auctionId,
    bidderName: params.bidderName,
    bidderAddress: params.bidderAddress,
    commitmentHex,
    envelopeText: envelopeToText(envelope),
    envelopeBytes: envelope.length,
    anonymousHintZeroed,
    aadString,
    submittedAt,
  };
}

export async function revealAndSettleBids(params: {
  submissions: SealedBidSubmission[];
  auctioneerKeys: SealKeyPair;
  overrideAadBidder?: string;
}): Promise<RevealedBid[]> {
  const revealed: RevealedBid[] = [];

  for (const sub of params.submissions) {
    const envelope = envelopeFromText(sub.envelopeText);
    const aad = buildBidAad(
      sub.auctionId,
      params.overrideAadBidder ?? sub.bidderAddress,
    );

    const plaintext = open({
      chainId: CHAIN_ID,
      purpose: AUCTION_PURPOSE,
      envelope,
      keys: params.auctioneerKeys,
      aad,
    });

    const payload = JSON.parse(dec.decode(plaintext)) as BidPayload;
    const expectedCommitment = await computeBidCommitment(payload);
    const commitmentValid = expectedCommitment === sub.commitmentHex;

    revealed.push({
      id: sub.id,
      bidderName: payload.bidderName,
      bidderAddress: payload.bidderAddress,
      amountQor: payload.amountQor,
      nonce: payload.nonce,
      memo: payload.memo,
      commitmentHex: sub.commitmentHex,
      commitmentValid,
      aadVerified: true,
      isWinner: false,
    });
  }

  revealed.sort((a, b) => b.amountQor - a.amountQor);
  if (revealed.length > 0 && revealed[0].commitmentValid) {
    revealed[0].isWinner = true;
  }

  return revealed;
}

export function fallbackRecipientFromKeys(keys: SealKeyPair): SealRecipient {
  return recipientOf(keys);
}
