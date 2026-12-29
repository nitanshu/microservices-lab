# This file should ensure the existence of records required to run the application in every environment (production,
# development, test). The code here should be idempotent so that it can be executed at any point in every environment.
# The data can then be loaded with the bin/rails db:seed command (or created alongside the database with db:setup).
#
# Example:
#
#   ["Action", "Comedy", "Drama", "Horror"].each do |genre_name|
#     MovieGenre.find_or_create_by!(name: genre_name)
#   end
items = [
  { sku: "KB-101", warehouse_code: "DEL-W1", available_quantity: 25, reserved_quantity: 0, status: "active" },
  { sku: "MS-202", warehouse_code: "DEL-W1", available_quantity: 2,  reserved_quantity: 0, status: "active" },
  { sku: "MN-303", warehouse_code: "BLR-W2", available_quantity: 0,  reserved_quantity: 0, status: "out_of_stock" },
  { sku: "HD-404", warehouse_code: "DEL-W1", available_quantity: 14, reserved_quantity: 0, status: "active" },
  { sku: "WC-505", warehouse_code: "BLR-W2", available_quantity: 9,  reserved_quantity: 0, status: "active" },
  { sku: "DK-606", warehouse_code: "MUM-W1", available_quantity: 6,  reserved_quantity: 0, status: "active" },
  { sku: "ST-707", warehouse_code: "DEL-W1", available_quantity: 30, reserved_quantity: 0, status: "active" },
  { sku: "MC-808", warehouse_code: "BLR-W2", available_quantity: 4,  reserved_quantity: 0, status: "active" }
]

items.each do |attrs|
  InventoryItem.find_or_create_by!(sku: attrs[:sku]) do |item|
    item.assign_attributes(attrs)
  end
end

puts "Seeded inventory_service: #{InventoryItem.count} inventory items"
