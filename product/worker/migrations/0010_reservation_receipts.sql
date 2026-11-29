-- Store the original result for each member's successfully applied reservation action.
CREATE TABLE app_reservation_receipts (
 member_id TEXT NOT NULL REFERENCES app_members(id),
 mutation TEXT NOT NULL,
 reservation_id TEXT NOT NULL REFERENCES app_reservations(id) ON DELETE CASCADE,
 request_json TEXT NOT NULL CHECK(json_valid(request_json)),
 response_json TEXT CHECK(response_json IS NULL OR json_valid(response_json)),
 PRIMARY KEY(member_id,mutation)
);
