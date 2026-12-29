require "rails_helper"

RSpec.describe "InventoryReservations API", type: :request do
  before do
    InventoryReservation.delete_all
  end

  describe "GET /inventory_reservations" do
    it "returns all reservations ordered newest-first" do
      older = InventoryReservation.create!(
        order_number: "ORD-1001",
        sku: "KB-101",
        quantity: 1,
        status: "reserved",
        expires_at: 15.minutes.from_now
      )
      newer = InventoryReservation.create!(
        order_number: "ORD-1002",
        sku: "MS-202",
        quantity: 2,
        status: "reserved",
        expires_at: 15.minutes.from_now
      )

      get "/inventory_reservations"

      expect(response).to have_http_status(:ok)
      body = JSON.parse(response.body)
      expect(body.map { |r| r["id"] }).to eq([ newer.id, older.id ])
    end

    it "filters reservations by order_number" do
      InventoryReservation.create!(
        order_number: "ORD-2001",
        sku: "KB-101",
        quantity: 1,
        status: "reserved",
        expires_at: 15.minutes.from_now
      )
      target = InventoryReservation.create!(
        order_number: "ORD-2002",
        sku: "HD-404",
        quantity: 3,
        status: "reserved",
        expires_at: 15.minutes.from_now
      )

      get "/inventory_reservations", params: { order_number: "ORD-2002" }

      expect(response).to have_http_status(:ok)
      body = JSON.parse(response.body)
      expect(body.map { |r| r["id"] }).to eq([ target.id ])
    end
  end
end
