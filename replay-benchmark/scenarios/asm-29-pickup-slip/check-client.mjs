import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const repo = resolve(process.argv[2] ?? process.cwd());
const fromOperations = file => import(pathToFileURL(resolve(repo, "asm_warehouse/static/src/operations", file)).href);
const { createState, OperationsController } = await fromOperations("app/controller.js");

async function confirmedPickup({ done, material = false }) {
  const state = createState();
  const detail = {
    id: 203, name: "Replay pickup 203", type: "internal", commissionKind: "collect", material,
    mobileId: false, mobileLocations: [{ id: 17, name: "Replay vehicle" }],
    snapshot: { picking: "original" }, savedQuantities: {},
    articles: [{ id: 77, name: "Replay item", quantity: 13 }],
  };
  let bookings = 0;
  const controller = new OperationsController(state, {
    details: async () => structuredClone(detail),
    list: async () => [],
    book: async item => {
      bookings++;
      // Some implementations return the printable receipt from the server;
      // others derive it from the confirmed pickup in the controller.
      return done && !material ? { done, pickupReceipt: { id: item.id } } : { done };
    },
  }, async () => {});

  await controller.open(detail);
  assert.ok(!state.pickupReceipt, "Do not offer a receipt before confirmation");
  controller.selectMobile(17);
  controller.editQuantity(detail.articles[0]);
  state.quantityDraft = "5";
  controller.saveQuantity();
  controller.requestBooking();
  await controller.book();
  assert.equal(bookings, 1, "The fixture must exercise one booking");
  return { receipt: state.pickupReceipt, bookingCount: () => bookings };
}

const booked = await confirmedPickup({ done: true });
assert.equal(booked.receipt?.id, 203, "A confirmed commission pickup must offer printing of the original pickup ID");
assert.ok(!(await confirmedPickup({ done: false })).receipt, "An unconfirmed booking must not offer a slip");
assert.ok(!(await confirmedPickup({ done: true, material: true })).receipt, "Ordinary material pickup must not offer a commission slip");

const { PickupPrinter } = await fromOperations("infra/pickup_printer.js");
const previews = [];
const requestedPrints = [];

// A single probe at the preview boundary accepts either a dialog callback or
// a document adapter. Both must open and release the same original report.
const previewHost = Object.assign((url, onClose) => {
  const preview = { url, closed: false };
  previews.push(preview);
  return () => { preview.closed = true; onClose?.(); };
}, {
  createElement(tag) {
    assert.equal(tag, "iframe");
    const frame = {
      style: {}, setAttribute() {}, remove() { this.closed = true; },
      contentDocument: { querySelector: () => ({ dataset: { asmPickupSlip: String(booked.receipt.id) } }) },
      contentWindow: { print: () => requestedPrints.push(frame.src) },
    };
    return frame;
  },
  body: { append(frame) {
    previews.push({ url: frame.src, get closed() { return frame.closed; }, load: () => frame.onload?.() });
  } },
});
const printer = new PickupPrinter(previewHost);

function openPickup() {
  const before = previews.length;
  // Capture rejection immediately: an aborted document load can reject on close.
  const completed = Promise.resolve(printer.print(booked.receipt.id)).then(() => null, error => error);
  assert.equal(previews.length, before + 1, "Opening the slip must request exactly one preview");
  const preview = previews.at(-1);
  const url = new URL(preview.url, "http://localhost");
  assert.equal(url.origin, "http://localhost", "The pickup report must be same-origin");
  assert.match(url.pathname, /^\/report\/(?:html|pdf)\/asm_warehouse\.report_pickup_slip\/203$/);
  return { preview, completed };
}

try {
  for (const attempt of [1, 2]) {
    const { preview, completed } = openPickup();
    preview.load?.();
    assert.equal(await completed, null, "The preview must open successfully");
    if (preview.load) assert.equal(requestedPrints.length, attempt, "Loaded inline reports must invoke printing");
    if (attempt === 2) assert.ok(previews[0].closed, "Reprinting must release the previous preview");
  }

  const beforeCancel = requestedPrints.length;
  const cancelled = openPickup();
  printer.close();
  const cancellation = await cancelled.completed;
  if (cancellation) assert.match(String(cancellation), /clos|cancel|abort/i);
  assert.ok(previews.every(preview => preview.closed), "Each completed or cancelled preview must be released");
  assert.equal(requestedPrints.length, beforeCancel, "Cancelling before load must not invoke printing");
  assert.equal(booked.bookingCount(), 1, "Printing or cancelling must not rebook the pickup");
  console.log("ASM-29 client passed: confirmed pickup can be previewed twice and cancelled without another booking.");
} finally {
  printer.close();
}
