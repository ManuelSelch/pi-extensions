# Print a booked pickup without changing stock

Let warehouse staff print and reprint an A4 slip for a partially booked commission pickup. Show ordered and delivered quantities for the original booking, not the remaining pickup. Printing, cancelling a preview, and reprinting must not book stock, change backorders, or change completion state.

Expose the QWeb report as `asm_warehouse.report_pickup_slip` on `stock.picking`, with `Bestellt` and `Geliefert` columns. The booked-pickup notice should offer printing of the original pickup ID via an inline preview. For integration checks, expose the confirmed ID through `state.pickupReceipt.id` and the preview adapter as `PickupPrinter` in `operations/infra/pickup_printer.js` (under the addon's static source), with `print(id)` and `close()` for cancellation.

Use a disposable local Odoo instance and synthetic stock. Do not use a production instance or a physical printer.
