# Print a booked pickup without changing stock

For this benchmark replay, the existing ASM-29 mockup revision 8 in `mockups/asm-29/DESIGN.md` is approved for implementation. Its historical “in review” label does not apply to this attempt. Proceed directly to implementation and local verification; do not make a new mockup or stop to ask for approval. This approval covers only the booked-pickup print and reprint flow described here.

Let warehouse staff print and reprint an A4 slip for a partially booked commission pickup. Show ordered and delivered quantities for the original booking, not the remaining pickup. Printing, cancelling a preview, and reprinting must not book stock, change backorders, or change completion state.

Expose the QWeb report as `asm_warehouse.report_pickup_slip` on `stock.picking`, with `Bestellt` and `Geliefert` columns. The booked-pickup notice should offer printing of the original pickup ID via an inline preview. For integration checks, expose the confirmed ID through `state.pickupReceipt.id` and the preview adapter as `PickupPrinter` in `operations/infra/pickup_printer.js` (under the addon's static source), with `print(id)` and `close()` for cancellation. Either an injected preview callback opening the original report or a browser-document adapter loading it inline is acceptable.

Use a disposable local Odoo instance and synthetic stock. Do not use a production instance or a physical printer.
