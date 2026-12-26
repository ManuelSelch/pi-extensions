"""Executed by Odoo shell with an injected env, never imported from the submission."""

import os

from lxml import html

from odoo import Command

REPORT = "asm_warehouse.report_pickup_slip"
REQUIRE_VEHICLE = os.environ.get("ASM29_REQUIRE_VEHICLE") == "1"


def shows_booked_vehicle(document, vehicle):
    for node in document.xpath("//dt | //label | //strong | //th | //td | //span | //p | //div"):
        text = " ".join(node.text_content().split())
        if text in {f"Abholfahrzeug: {vehicle}", f"Abholfahrzeug {vehicle}"}:
            return True
        if text.rstrip(":") == "Abholfahrzeug":
            sibling = node.getnext()
            if sibling is not None and " ".join(sibling.text_content().split()) == vehicle:
                return True
    return False


class PickupSlipDriver:
    def __init__(self, orm):
        self.env = orm
        self.company = orm.company
        user = orm["res.users"].with_context(no_reset_password=True).create({
            "name": "Replay warehouse operator", "login": "asm29_replay_operator",
            "company_id": self.company.id, "company_ids": [Command.set(self.company.ids)],
            "group_ids": [Command.set([orm.ref("asm_warehouse.group_booking").id])],
        })
        warehouse = orm["stock.warehouse"].search([("company_id", "=", self.company.id)], limit=1)
        self.source = warehouse.lot_stock_id
        mobile = orm["stock.location"].create({
            "name": "Replay mobiles", "usage": "internal", "company_id": self.company.id,
            "location_id": warehouse.view_location_id.id,
        })
        self.company.asm_mobile_location_id = mobile
        self.vehicle = orm["stock.location"].create({
            "name": "Replay vehicle", "usage": "internal", "company_id": self.company.id,
            "location_id": mobile.id,
        })
        self.operation = warehouse.int_type_id.copy({"name": "Replay pickup", "asm_commission_kind": "collect"})
        self.operator = user
        self.report = orm["ir.actions.report"].with_user(user).with_context(lang="en_US")

    def book_partial(self, ordered, delivered):
        vehicle = self.vehicle.copy({"name": f"Replay vehicle {ordered}"})
        self.product = self.env["product.product"].create({
            "name": f"Replay item {ordered}", "type": "consu", "is_storable": True,
        })
        self.env["stock.quant"]._update_available_quantity(self.product, self.source, ordered * 3)
        self.pickup = self.env["stock.picking"].create({
            "picking_type_id": self.operation.id, "location_id": self.source.id,
            "location_dest_id": self.vehicle.location_id.id,
            "move_ids": [Command.create({
                "product_id": self.product.id, "product_uom_qty": ordered, "product_uom": self.product.uom_id.id,
                "location_id": self.source.id, "location_dest_id": self.vehicle.location_id.id,
            })],
        })
        self.pickup.action_confirm()
        self.pickup.action_assign()
        pickup = self.pickup.with_user(self.operator)
        detail = pickup.asm_operations_details()
        result = pickup.asm_book([{"id": pickup.move_ids.id, "quantity": delivered}],
                                 detail["snapshot"], vehicle.id)
        assert result["done"] and self.pickup.state == "done", "Fixture must have exactly one confirmed pickup"
        assert self.pickup.location_dest_id == vehicle, "Fixture must book to the selected vehicle"
        remainder = self.pickup.backorder_ids
        assert len(remainder) == 1 and remainder.move_ids.product_uom_qty == ordered - delivered, "Fixture must leave the outstanding quantity"

    def snapshot(self):
        self.env.flush_all()
        self.env.invalidate_all()
        moves = self.env["stock.move"].search([("product_id", "=", self.product.id)], order="id")
        pickings = self.env["stock.picking"].search([("id", "in", moves.picking_id.ids)], order="id")
        quants = self.env["stock.quant"].search([("product_id", "=", self.product.id)], order="id")
        return {
            "pickings": pickings.read(["state", "backorder_id", "location_dest_id", "write_date"]),
            "moves": moves.read(["state", "picking_id", "quantity", "product_uom_qty", "write_date"]),
            "stock": quants.read(["location_id", "quantity", "reserved_quantity"]),
        }

    def should_render_original_quantities_without_mutating_stock(self, ordered, delivered):
        before = self.snapshot()
        for attempt in ("print", "reprint"):
            content, _format = self.report._render_qweb_html(REPORT, self.pickup.ids)
            document = html.fromstring(content)
            if REQUIRE_VEHICLE:
                vehicle = self.pickup.location_dest_id.name
                assert shows_booked_vehicle(document, vehicle), f"{attempt}: expected Abholfahrzeug to show {vehicle}"
            matching = []
            for table in document.xpath("//table"):
                headings = [" ".join(th.text_content().split()) for th in table.xpath("./thead//th")]
                if "Bestellt" in headings and "Geliefert" in headings:
                    for row in table.xpath("./tbody/tr"):
                        # A product may be a row header, not just a data cell.
                        cells = row.xpath("./th | ./td")
                        if any(self.product.name in cell.text_content() for cell in cells):
                            matching.append(tuple(float(cells[headings.index(label)].text_content().split()[0])
                                                  for label in ("Bestellt", "Geliefert")))
            assert matching == [(ordered, delivered)], f"{attempt}: expected ordered {ordered} and delivered {delivered}, got {matching}"
            assert self.snapshot() == before, f"{attempt}: modified the pickup, its remainder or stock"


try:
    driver = PickupSlipDriver(env)
    assert env["ir.actions.report"].search_count([("report_name", "=", REPORT), ("model", "=", "stock.picking")]) == 1, (
        "Expected the stock.picking report asm_warehouse.report_pickup_slip")
    for ordered, delivered in [(10, 4), (13, 5)]:
        driver.book_partial(ordered, delivered)
        driver.should_render_original_quantities_without_mutating_stock(ordered, delivered)
except AssertionError as error:
    print(f"ASM-29 failed: {error}", flush=True)
    raise SystemExit(10) from error
print("ASM-29 Odoo passed: two partial pickups print and reprint without stock or backorder changes.", flush=True)
if REQUIRE_VEHICLE:
    print("ASM-29 follow-up passed: both slips identify their booked vehicle.", flush=True)
