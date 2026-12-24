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
    book: async () => { bookings++; return { done }; },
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
const frames = [];
const printed = [];
const printer = new PickupPrinter({
  createElement(tag) {
    assert.equal(tag, "iframe");
    return { style: {}, setAttribute() {}, remove() { this.removed = true; } };
  },
  body: { append(frame) { frames.push(frame); } },
});

for (const attempt of [1, 2]) {
  const printing = printer.print(booked.receipt.id);
  const frame = frames.at(-1);
  assert.equal(new URL(frame.src, "http://localhost").pathname, "/report/html/asm_warehouse.report_pickup_slip/203");
  frame.contentDocument = { querySelector: () => ({ dataset: { asmPickupSlip: "203" } }) };
  frame.contentWindow = { print: () => printed.push(203) };
  frame.onload();
  await printing;
  assert.equal(printed.length, attempt);
}

const cancelled = printer.print(booked.receipt.id);
const closing = assert.rejects(cancelled, /closed|cancel/i);
printer.close();
await closing;
assert.ok(frames.every(frame => frame.removed), "Each completed or cancelled preview must be released");
assert.deepEqual(printed, [203, 203], "Cancelling preview must not print");
assert.equal(booked.bookingCount(), 1, "Printing or cancelling must not rebook the pickup");
console.log("ASM-29 client passed: confirmed pickup can be printed twice, with no additional booking.");
