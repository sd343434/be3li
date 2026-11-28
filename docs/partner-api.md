# be3li Partner API — delivery companies

For a delivery company that runs its own dispatch system. be3li hands the
company delivery tasks; the company's system reads them and reports progress.

## Authentication

Every request carries the company's key:

```
X-Api-Key: be3li_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

The key is issued by the be3li admin team when the company is opened, and is
shown once. A new key can be issued at any time; the old one stops working at
once. Requests without a valid key get `401`.

## List tasks

```
GET /partner/deliveries?status=open
```

`status` is `open` (default), or one of `unassigned`, `accepted`, `picked_up`,
`out_for_delivery`, `delivered`.

Each task:

| Field | Meaning |
|---|---|
| `id` | Task id — use it to report status |
| `orderNumber` | be3li order number, shown to buyer and seller |
| `status` | Current state |
| `speed` | `same_day` or `next_day` |
| `pickup` | `{ name, phone, address, lat, lng }` — the seller |
| `dropoff` | `{ name, phone, address, lat, lng }` — the buyer |
| `itemsSummary`, `itemsCount` | What is being carried |
| `cashToCollect` | Amount to collect from the buyer at the door (0 when paid online) |
| `courierEarning` | The delivery fee be3li pays the company for this task |

## Report progress

```
POST /partner/deliveries/{id}/status
{ "status": "accepted", "driverName": "Ahmad", "driverPhone": "+9627…" }
```

Statuses, in order:

1. `accepted` — the company takes the task (or `rejected` to hand it back to be3li).
2. `picked_up` — collected from the seller.
3. `out_for_delivery` — on the way to the buyer.
4. `delivered` — **requires** `code`: the 4-digit code the buyer gives the driver at the door.

`driverName` and `driverPhone` are optional on any call; the buyer sees them
while tracking the order. A step out of order gets `409 delivery_state_invalid`;
a wrong code gets `400 delivery_code_invalid`.

## Webhook (optional)

If the company gave be3li an https address, be3li POSTs to it when a task is
handed over:

```
{ "event": "delivery.assigned", "deliveryId": "…", "orderNumber": 1047 }
```

The header `X-Be3li-Signature` is the HMAC-SHA256 of the raw body with the
company's webhook secret. The webhook is a hint only — the list endpoint is the
source of truth, so a missed webhook loses nothing.

## Money

Cash collected at the door belongs to be3li until settled; delivery fees are
owed to the company. Both appear on the company's statement in the be3li panel,
and the be3li admin team settles them together.
