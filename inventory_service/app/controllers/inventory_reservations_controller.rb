class InventoryReservationsController < ApplicationController
  def index
    reservations = InventoryReservation.order(created_at: :desc)
    reservations = reservations.where(order_number: params[:order_number]) if params[:order_number].present?
    render json: reservations, status: :ok
  end
end
